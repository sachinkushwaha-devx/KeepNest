import { Request, Response, NextFunction } from "express";
import { Collection, SavedItem } from "../../database";
import { createSavedItemSchema } from "./saved-items.validation";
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
    // Strict allow-list: only permit these fields to be updated
    const updatePayload: Record<string, unknown> = {
      title: req.body.title,
      description: req.body.description,
      originalUrl: req.body.originalUrl,
      canonicalUrl: req.body.canonicalUrl,
      platform: req.body.platform,
      contentType: req.body.contentType,
      actionType: req.body.actionType,
      thumbnailUrl: req.body.thumbnailUrl,
      metadata: req.body.metadata,
      tags: req.body.tags,
      captureMethod: req.body.captureMethod,
    };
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