import { z } from "zod";

export const createCollectionSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long"),
  description: z.string().max(500, "Description too long").optional(),
  icon: z.string().url("Icon must be a valid URL").optional(),
  color: z.string().max(20, "Color too long").optional(),
  isDefault: z.boolean().default(false),
});

export const updateCollectionSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long").optional(),
  description: z.string().max(500, "Description too long").optional(),
  icon: z.string().url("Icon must be a valid URL").optional(),
  color: z.string().max(20, "Color too long").optional(),
  isDefault: z.boolean().optional(),
});

export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;
export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>;