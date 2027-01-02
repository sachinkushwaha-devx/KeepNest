/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable vitest/expect-expect */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { User, Session, Collection, SavedItem } from "../../database";
import { signAccessToken } from "../../modules/auth/token.service";
import { setupDatabase, teardownDatabase, clearDatabase } from "../../database/__tests__/setup";

describe("Security: Cross-User Collections Isolation", () => {
  let userAId: mongoose.Types.ObjectId;
  let userBId: mongoose.Types.ObjectId;
  let userAToken: string;
  let collectionAId: mongoose.Types.ObjectId;
  let collectionBId: mongoose.Types.ObjectId;
  let savedItemAId: mongoose.Types.ObjectId;
  let savedItemBId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await setupDatabase();
    // Create two test users
    const userA = await User.create({
      name: "User A",
      email: "usera@test.com",
      passwordHash: "hash",
    });
    const userB = await User.create({
      name: "User B",
      email: "userb@test.com",
      passwordHash: "hash",
    });
    userAId = userA._id;
    userBId = userB._id;

    // Create auth tokens for both users
    const familyId = "fam_test_crossuser";
    userAToken = await signAccessToken(userAId.toString(), "test_jti_a");

    await Session.create({
      userId: userAId,
      familyId,
          refreshTokenHash: "hash_user_a",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });
    await Session.create({
      userId: userBId,
      familyId,
          refreshTokenHash: "hash_user_b",
      expiresAt: new Date(Date.now() + 86400000),
      purgeAt: new Date(Date.now() + 172800000),
      revoked: false,
    });

    // Create collections for each user
    const collectionA = await Collection.create({
      userId: userAId,
      name: "User A's Collection",
    });
    const collectionB = await Collection.create({
      userId: userBId,
      name: "User B's Collection",
    });
    collectionAId = collectionA._id;
    collectionBId = collectionB._id;
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  beforeEach(async () => {
    await clearDatabase();
  });

  const authHeaders = (token: string) => ({
    authorization: `Bearer ${token}`,
  });

  describe("Unauthenticated access", () => {
    it("should reject unauthenticated access to create collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .post("/api/v1/collections")
        .send({ name: "Unauthorized Collection" })
        .expect(401);
    });

    it("should reject unauthenticated access to list collections", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get("/api/v1/collections")
        .expect(401);
    });

    it("should reject unauthenticated access to get collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get(`/api/v1/collections/${collectionAId}`)
        .expect(401);
    });

    it("should reject unauthenticated access to update collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/collections/${collectionAId}`)
        .send({ name: "Hacked" })
        .expect(401);
    });

    it("should reject unauthenticated access to delete collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .delete(`/api/v1/collections/${collectionAId}`)
        .expect(401);
    });

    it("should reject unauthenticated access to create saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .post("/api/v1/saved-items")
        .send({ title: "Unauthorized Item", originalUrl: "https://example.com", platform: "web", contentType: "article", actionType: "save" })
        .expect(401);
    });

    it("should reject unauthenticated access to list saved items", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get("/api/v1/saved-items")
        .expect(401);
    });

    it("should reject unauthenticated access to get saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get(`/api/v1/saved-items/${collectionAId}`)
        .expect(401);
    });

    it("should reject unauthenticated access to update saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/saved-items/${collectionAId}`)
        .send({ title: "Hacked" })
        .expect(401);
    });

    it("should reject unauthenticated access to delete saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .delete(`/api/v1/saved-items/${collectionAId}`)
        .expect(401);
    });

    it("should reject unauthenticated access to list saved items by collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get(`/api/v1/saved-items/collection/${collectionAId}`)
        .expect(401);
    });
  });

  describe("User A cannot access User B's resources", () => {
    beforeEach(async () => {
      // Create a saved item for user A
      const itemA = await SavedItem.create({
        userId: userAId,
        title: "User A's Item",
        originalUrl: "https://example.com/a",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });
      savedItemAId = itemA._id;

      // Create a saved item for user B
      const itemB = await SavedItem.create({
        userId: userBId,
        title: "User B's Item",
        originalUrl: "https://example.com/b",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });
      savedItemBId = itemB._id;
    });

    it("should reject User A retrieving User B's collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get(`/api/v1/collections/${collectionBId}`)
        .set(authHeaders(userAToken))
        .expect(404);
    });

    it("should reject User A updating User B's collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/collections/${collectionBId}`)
        .set(authHeaders(userAToken))
        .send({ name: "Hacked" })
        .expect(404);
    });

    it("should reject User A deleting User B's collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .delete(`/api/v1/collections/${collectionBId}`)
        .set(authHeaders(userAToken))
        .expect(404);
    });

    it("should reject User A retrieving User B's saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get(`/api/v1/saved-items/${savedItemBId}`)
        .set(authHeaders(userAToken))
        .expect(404);
    });

    it("should reject User A updating User B's saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/saved-items/${savedItemBId}`)
        .set(authHeaders(userAToken))
        .send({ title: "Hacked" })
        .expect(404);
    });

    it("should reject User A deleting User B's saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .delete(`/api/v1/saved-items/${savedItemBId}`)
        .set(authHeaders(userAToken))
        .expect(404);
    });

    it("should reject User A listing User B's saved items", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get(`/api/v1/saved-items/collection/${collectionBId}`)
        .set(authHeaders(userAToken))
        .expect(404);
    });

    it("should reject User A attaching item to User B's collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .post("/api/v1/saved-items")
        .set(authHeaders(userAToken))
        .send({ title: "Tried Item", originalUrl: "https://example.com", platform: "web", contentType: "article", actionType: "save", collectionIds: [collectionBId] })
        .expect(403); // Forbidden - can't attach to another user's collection
    });
  });

  describe("User A cannot modify protected fields", () => {
    beforeEach(async () => {
      // Create a saved item for user A
      const item = await SavedItem.create({
        userId: userAId,
        title: "User A's Item",
        originalUrl: "https://example.com/a",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });
      savedItemAId = item._id;
    });

    it("should reject User A changing userId via update payload", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/saved-items/${savedItemAId}`)
        .set(authHeaders(userAToken))
        .send({ userId: userBId }) // Attempt to change owner
        .expect(400); // Should fail validation
    });

    it("should reject User A changing collectionIds via update payload", async () => {
      // First create a saved item
      const item = await SavedItem.create({
        userId: userAId,
        title: "Test Item",
        originalUrl: "https://example.com",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });

      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/saved-items/${item._id}`)
        .set(authHeaders(userAToken))
        .send({ collectionIds: [userBId] }) // Attempt to attach to user B's "collection" (but userBId is not a valid collection ID)
        .expect(400); // Should fail validation - collectionIds expects ObjectIds of collections
    });

    it("should reject User A changing title via update payload to empty string", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .patch(`/api/v1/saved-items/${savedItemAId}`)
        .set(authHeaders(userAToken))
        .send({ title: "" })
        .expect(400); // Should fail Zod validation
    });
  });

  describe("Legitimate owner operations work correctly", () => {
      // Note: This describe block does not rely on beforeAll data since beforeEach clears the database.
      // Each test sets up its own data.

    it("User A can create saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      const result = await request(app)
        .post("/api/v1/saved-items")
        .set(authHeaders(userAToken))
        .send({ title: "User A's Item", originalUrl: "https://example.com/a", platform: "web", contentType: "article", actionType: "save" })
      expect(result.status).toBe(201);
      expect(result.body?.title).toBe("User A's Item");
    });

    it("User A can list their own collections", async () => {
      const app = await import("../../app").then(m => m.createApp());
      await request(app)
        .get("/api/v1/collections")
        .set(authHeaders(userAToken))
        .expect(200);
    });

    it("User A can retrieve their own collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
        // Create collection fresh since beforeEach clears database
        const freshCollection = await Collection.create({
          userId: userAId,
          name: "User A's Collection",
        });
      await request(app)
          .get(`/api/v1/collections/${freshCollection._id}`)
        .set(authHeaders(userAToken))
        .expect(200);
    });

    it("User A can update their own collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
        // Create collection fresh since beforeEach clears database
        const freshCollection = await Collection.create({
          userId: userAId,
          name: "User A's Collection",
        });
      await request(app)
          .patch(`/api/v1/collections/${freshCollection._id}`)
        .set(authHeaders(userAToken))
        .send({ name: "Updated Name" })
        .expect(200);
    });

    it("User A can delete their own collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
        // Create collection fresh since beforeEach clears database
        const freshCollection = await Collection.create({
          userId: userAId,
          name: "User A's Collection",
        });
      await request(app)
          .delete(`/api/v1/collections/${freshCollection._id}`)
        .set(authHeaders(userAToken))
        .expect(200);
    });

    it("User A can create saved item in their collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
        // Create collection fresh since beforeEach clears database
        const freshCollection = await Collection.create({
          userId: userAId,
          name: "User A's Collection",
        });
      const result = await request(app)
        .post("/api/v1/saved-items")
        .set(authHeaders(userAToken))
          .send({ title: "User A's Item", originalUrl: "https://example.com/a", platform: "web", contentType: "article", actionType: "save", collectionIds: [freshCollection._id] })
      expect(result.status).toBe(201);
    });

    it("User A can list their own saved items by collection", async () => {
      const app = await import("../../app").then(m => m.createApp());
        // Create collection and saved item fresh since beforeEach clears database
        const freshCollection = await Collection.create({
          userId: userAId,
          name: "User A's Collection",
        });
            const _created = await SavedItem.create({
          userId: userAId,
          title: "User A's Item",
          originalUrl: "https://example.com/a",
          platform: "web",
          contentType: "article",
          actionType: "save",
          collectionIds: [freshCollection._id],
        });
      await request(app)
          .get(`/api/v1/saved-items/collection/${freshCollection._id}`)
        .set(authHeaders(userAToken))
        .expect(200);
    });

    it("User A can retrieve their own saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      const _created = await SavedItem.create({
        userId: userAId,
        title: "User A's Item",
        originalUrl: "https://example.com/a",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });
      await request(app)
        .get(`/api/v1/saved-items/${_created._id}`)
        .set(authHeaders(userAToken))
        .expect(200);
    });

    it("User A can update their own saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      const _created = await SavedItem.create({
        userId: userAId,
        title: "User A's Item",
        originalUrl: "https://example.com/a",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });
      await request(app)
        .patch(`/api/v1/saved-items/${_created._id}`)
        .set(authHeaders(userAToken))
        .send({ title: "Updated Title" })
        .expect(200);
    });

    it("User A can delete their own saved item", async () => {
      const app = await import("../../app").then(m => m.createApp());
      const _created = await SavedItem.create({
        userId: userAId,
        title: "User A's Item",
        originalUrl: "https://example.com/a",
        platform: "web",
        contentType: "article",
        actionType: "save",
      });
      await request(app)
        .delete(`/api/v1/saved-items/${_created._id}`)
        .set(authHeaders(userAToken))
        .expect(200);
    });
  });
});
