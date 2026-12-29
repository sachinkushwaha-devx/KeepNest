import { Router } from "express";
import {
  createCollection,
  listCollections,
  getCollection,
  updateCollection,
  deleteCollection,
} from "./collections.controller";
import { originMiddleware } from "../../modules/auth/csrf.middleware";

const router: Router = Router();

// POST /api/v1/collections - Create a new collection
router.post("/", originMiddleware, createCollection);

// GET /api/v1/collections - List user's collections with pagination
router.get("/", originMiddleware, listCollections);

// GET /api/v1/collections/:id - Get a collection by ID
router.get("/:id", originMiddleware, getCollection);

// PATCH /api/v1/collections/:id - Update collection name and description
router.patch("/:id", originMiddleware, updateCollection);

// DELETE /api/v1/collections/:id - Delete a collection
router.delete("/:id", originMiddleware, deleteCollection);

export { router as collectionsRouter };