import { z } from "zod";

export const emailSchema = z.string().email("Invalid email address").transform((val) => val.toLowerCase().trim());

export const urlSchema = z.string().url("Invalid URL");

export const platformSchema = z.enum([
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
]);

export const contentTypeSchema = z.enum([
  "video",
  "image",
  "article",
  "shopping",
  "music",
  "learning",
  "bookmark",
]);

export const actionTypeSchema = z.enum([
  "save",
  "like",
  "follow",
  "bookmark",
  "purchase",
  "view",
]);

export const captureMethodSchema = z.enum(["automatic", "manual"]);

export const integrationStatusSchema = z.enum(["disconnected", "pending", "connected", "error"]);

export const syncEventStatusSchema = z.enum(["pending", "processed", "failed"]);

export const objectIdSchema = z.string().uuid("Invalid ID format");

export const userCreateSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  email: emailSchema,
  passwordHash: z.string().min(1, "Password hash is required"),
  avatar: urlSchema.optional(),
});

export const collectionCreateSchema = z.object({
  userId: objectIdSchema,
  name: z.string().min(1, "Name is required").max(100),
  description: z.string().max(500).optional(),
  icon: urlSchema.optional(),
  color: z.string().max(20).optional(),
  parentId: objectIdSchema.optional(),
  isDefault: z.boolean().default(false),
});

export const savedItemCreateSchema = z.object({
  userId: objectIdSchema,
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().max(1000).optional(),
  originalUrl: urlSchema,
  canonicalUrl: urlSchema.optional(),
  platform: platformSchema,
  contentType: contentTypeSchema,
  actionType: actionTypeSchema,
  thumbnailUrl: urlSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  collectionIds: z.array(objectIdSchema).default([]),
  tags: z.array(z.string().max(30)).default([]),
  captureMethod: captureMethodSchema.default("manual"),
  capturedAt: z.coerce.date().default(() => new Date()),
});

export const integrationCreateSchema = z.object({
  userId: objectIdSchema,
  platform: z.string().min(1, "Platform is required").max(50),
  status: integrationStatusSchema.default("disconnected"),
  permissions: z.array(z.string()).default([]),
});

export const syncEventCreateSchema = z.object({
  userId: objectIdSchema,
  eventId: z.string().min(1, "Event ID is required"),
  eventType: z.string().min(1, "Event type is required"),
  status: syncEventStatusSchema.default("pending"),
  attempts: z.number().int().nonnegative().default(0),
});