import { Router } from "express";
import {
  createCollection,
  listCollections,
  getCollection,
  updateCollection,
  deleteCollection,
} from "./collections.controller";
import { authMiddleware } from "../../middleware/auth.middleware";

const router: Router = Router();

// POST /api/v1/collections - Create a new collection
router.post("/", authMiddleware, createCollection);

// GET /api/v1/collections - List user's collections with pagination
router.get("/", authMiddleware, listCollections);

// GET /api/v1/collections/:id - Get a collection by ID
router.get("/:id", authMiddleware, getCollection);

// PATCH /api/v1/collections/:id - Update collection name and description
router.patch("/:id", authMiddleware, updateCollection);

// DELETE /api/v1/collections/:id - Delete a collection
router.delete("/:id", authMiddleware, deleteCollection);

export { router as collectionsRouter };