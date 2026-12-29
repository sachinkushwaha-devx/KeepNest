import { Router } from "express";
import {
  createSavedItem,
  listSavedItemsByCollection,
  getSavedItem,
  updateSavedItem,
  removeSavedItem,
} from "./saved-items.controller";
import { originMiddleware } from "../../modules/auth/csrf.middleware";

const router: Router = Router();

// POST /api/v1/saved-items - Create a new saved item
router.post("/", originMiddleware, createSavedItem);

// GET /api/v1/saved-items/collection/:collectionId - List saved items by collection with pagination
router.get("/collection/:collectionId", originMiddleware, listSavedItemsByCollection);

// GET /api/v1/saved-items/:id - Get a saved item by ID
router.get("/:id", originMiddleware, getSavedItem);

// PATCH /api/v1/saved-items/:id - Update saved item metadata
router.patch("/:id", originMiddleware, updateSavedItem);

// DELETE /api/v1/saved-items/:id - Remove a saved item
router.delete("/:id", originMiddleware, removeSavedItem);

export { router as savedItemsRouter };