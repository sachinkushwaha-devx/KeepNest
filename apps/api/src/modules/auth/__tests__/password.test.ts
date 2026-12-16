/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from "vitest";
import { hashPassword, comparePassword } from "../password.service";

describe("Password Service", () => {
  it("should hash and verify a valid password", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    expect(hash).toBeDefined();
    expect(typeof hash).toBe("string");
    expect(hash.length).toBeGreaterThan(0);

    const valid = await comparePassword("correct-horse-battery-staple", hash);
    expect(valid).toBe(true);
  });

  it("should reject wrong password", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    const valid = await comparePassword("wrong-password", hash);
    expect(valid).toBe(false);
  });

  it("should reject password too short", async () => {
    await expect(hashPassword("short")).rejects.toThrow();
  });

  it("should reject password too long", async () => {
    const longPass = "a".repeat(129);
    await expect(hashPassword(longPass)).rejects.toThrow();
  });

  it("should throw AuthError with status 400 for invalid length", async () => {
    try {
      await hashPassword("short");
      expect(false).toBe(true); // should not reach
    } catch (err) {
      const authErr = err as any;
      expect(authErr.statusCode).toBe(400);
      expect(authErr.code).toBe("PASSWORD_LENGTH_INVALID");
    }
  });

  it("should produce different hashes for same password (salted)", async () => {
    const hash1 = await hashPassword("same-password");
    const hash2 = await hashPassword("same-password");
    expect(hash1).not.toBe(hash2);
  });
});