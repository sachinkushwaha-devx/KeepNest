import { Request, Response, NextFunction } from "express";
import { Collection, SavedItem } from "../../database";
import { createSavedItemSchema, updateSavedItemSchema, z } from "./saved-items.validation";
import { createAuthError } from "../../modules/auth/auth.types";

export async function createSavedItem(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const validated = createSavedItemSchema.parse(req.body);
    // Verify collection ownership if collectionIds are provided
    if (validated.collectionIds && validated.collectionIds.length > 0) {
      for (const collectionId of validated.collectionIds) {
        const collection = await Collection.findOne({
          _id: collectionId,
          userId: req.user.id,
        });
        if (!collection) {
          throw createAuthError(403, "FORBIDDEN", "Cannot attach item to another user's collection");
        }
      }
    }
    const savedItem = await SavedItem.create({
      ...validated,
      userId: req.user.id,
    });
    res.status(201).json({
      data: savedItem,
      message: "Saved item created successfully",
    });
  } catch (error: any) {
    const err: Error = error instanceof Error ? error : new Error(error.message);
    // Convert Mongoose validation errors to Zod errors for consistent handling
    if (error.name === "ValidationError") {
          const zodErr = new Error("Validation failed");
      zodErr.name = "ZodError";
          (zodErr as any).issues = (err as any).issues || [{ path: "", message: err.message }];
      throw zodErr;
    }
    next(err);
  }
}

export async function listSavedItemsByCollection(
  req: Request<{ collectionId: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    // Verify collection ownership
    const collection = await Collection.findOne({
      _id: req.params.collectionId,
      userId: req.user.id,
    }).lean();

    if (!collection) {
      return next(new Error("Collection not found or access denied"));
    }

    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const skip = (page - 1) * limit;

    const filter: any = {
      userId: req.user.id,
      collectionIds: req.params.collectionId,
    };

    const [savedItems, total] = await Promise.all([
      SavedItem.find(filter)
        .sort({ capturedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SavedItem.countDocuments(filter),
    ]);

    const result: any = {
      data: savedItems,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };

    res.json({
      data: result,
      message: "Saved items retrieved successfully",
    });
  } catch (error: any) {
    return next(new Error(error.message));
  }
}

export async function getSavedItem(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const savedItem = await SavedItem.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!savedItem) {
      return next(new Error("Saved item not found"));
    }

    res.json({
      data: savedItem,
      message: "Saved item retrieved successfully",
    });
  } catch (error: any) {
    return next(new Error(error.message));
  }
}

export async function updateSavedItem(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    // Validate using Zod schema
    const validated = updateSavedItemSchema.parse(req.body);
    // Strict allow-list: only permit these fields to be updated
    const updatePayload: Record<string, unknown> = {
      title: validated.title,
      description: validated.description,
      originalUrl: validated.originalUrl,
      canonicalUrl: validated.canonicalUrl,
      platform: validated.platform,
      contentType: validated.contentType,
      actionType: validated.actionType,
      thumbnailUrl: validated.thumbnailUrl,
      metadata: validated.metadata,
      tags: validated.tags,
      captureMethod: validated.captureMethod,
    };
    // Explicitly reject protected fields from update payload
    // These fields must NOT be modifiable by any user
    if ((updatePayload as Record<string, unknown>).userId) {
      throw createAuthError(400, "MASS_ASSIGNMENT", "Cannot modify userId");
    }
    if ((updatePayload as Record<string, unknown>)._id) {
      throw createAuthError(400, "MASS_ASSIGNMENT", "Cannot modify _id");
    }
    if ((updatePayload as Record<string, unknown>).createdAt) {
      throw createAuthError(400, "MASS_ASSIGNMENT", "Cannot modify createdAt");
    }
    if ((updatePayload as Record<string, unknown>).collectionIds) {
      throw createAuthError(400, "MASS_ASSIGNMENT", "Cannot modify collectionIds");
    }
    // Remove protected fields from payload before proceeding
    delete updatePayload.userId;
    delete updatePayload._id;
    delete updatePayload.createdAt;
    delete updatePayload.collectionIds;
    // Remove any undefined/null values to avoid Mongoose schema validation
    Object.keys(updatePayload).forEach(
      (key) => updatePayload[key] === undefined && delete updatePayload[key]
    );

    const savedItem = await SavedItem.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.user.id,
      },
      { ...updatePayload, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).lean();

    if (!savedItem) {
      return next(new Error("Saved item not found"));
    }

    res.json({
      data: savedItem,
      message: "Saved item updated successfully",
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      console.error("Zod validation error:", error.message);
      res.status(400).json({ error: "VALIDATION_ERROR", message: "Invalid input" });
      return;
    }
    return next(new Error(error.message));
  }
}

export async function removeSavedItem(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const savedItem = await SavedItem.findOneAndDelete({
      _id: req.params.id,
      userId: (req as any).user?.id,
    }).lean();

    if (!savedItem) {
      return next(new Error("Saved item not found"));
    }

    res.json({
      data: { id: savedItem._id },
      message: "Saved item removed successfully",
    });
  } catch (error: any) {
    return next(new Error(error.message));
  }
}