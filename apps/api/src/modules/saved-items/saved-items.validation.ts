import { z } from "zod";

export const createSavedItemSchema = z.object({
  title: z.string().min(1, "Title is required").max(200, "Title too long"),
  description: z.string().max(1000, "Description too long").optional(),
  originalUrl: z.string().url("Original URL must be a valid URL"),
  canonicalUrl: z.string().url("Canonical URL must be a valid URL").optional(),
  platform: z.enum([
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
  ]),
  contentType: z.enum(["video", "image", "article", "shopping", "music", "learning", "bookmark"]),
  actionType: z.enum(["save", "like", "follow", "bookmark", "purchase", "view"]),
  thumbnailUrl: z.string().url("Thumbnail URL must be a valid URL").optional(),
  metadata: z.record(z.unknown()).default({}),
  tags: z.array(z.string().max(30)).default([]),
  captureMethod: z.enum(["automatic", "manual"]).default("manual"),
});

export type CreateSavedItemInput = z.infer<typeof createSavedItemSchema>;