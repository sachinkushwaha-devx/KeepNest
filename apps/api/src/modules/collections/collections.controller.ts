import { Request, Response, NextFunction } from "express";
import { Collection } from "../../database";
import { createCollectionSchema, updateCollectionSchema } from "./collections.validation";
import { createAuthError } from "../../modules/auth/auth.types";

export async function createCollection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const validated = createCollectionSchema.parse(req.body);
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const collection = await Collection.create({
      ...validated,
      userId: req.user.id,
    });
    res.status(201).json({
      data: collection,
      message: "Collection created successfully",
    });
  } catch (error: any) {
    const err: Error = error instanceof Error ? error : new Error(error.message);
    next(err);
  }
}

export async function listCollections(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const skip = (page - 1) * limit;

    const filter: any = { userId: req.user.id };
    if (req.query.parentId) {
      filter.parentId = req.query.parentId as string;
    }

    const [collections, total] = await Promise.all([
      Collection.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Collection.countDocuments(filter),
    ]);

    const result: any = {
      data: collections,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };

    res.json({
      data: result,
      message: "Collections retrieved successfully",
    });
  } catch (error: any) {
    const err: Error = error instanceof Error ? error : new Error(error.message);
    next(err);
  }
}

export async function getCollection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const collection = await Collection.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!collection) {
      return next(new Error("Collection not found"));
    }

    res.json({
      data: collection,
      message: "Collection retrieved successfully",
    });
  } catch (error: any) {
    return next(new Error(error.message));
  }
}

export async function updateCollection(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const validated = updateCollectionSchema.parse(req.body);

    const collection = await Collection.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.user.id,
      },
      { ...validated, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).lean();

    if (!collection) {
      return next(new Error("Collection not found"));
    }

    res.json({
      data: collection,
      message: "Collection updated successfully",
    });
  } catch (error: any) {
    return next(new Error(error.message));
  }
}

export async function deleteCollection(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw createAuthError(401, "INVALID_ACCESS_TOKEN", "User not authenticated");
    }
    const collection = await Collection.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    }).lean();

    if (!collection) {
      return next(new Error("Collection not found"));
    }

    res.json({
      data: { id: collection._id },
      message: "Collection deleted successfully",
    });
  } catch (error: any) {
    return next(new Error(error.message));
  }
}