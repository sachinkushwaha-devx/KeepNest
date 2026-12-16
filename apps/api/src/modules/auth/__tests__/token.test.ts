/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from "vitest";
import { signAccessToken, verifyAccessToken } from "../token.service";

describe("Token Service", () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const jti = "jtI_001";

  it("should sign and verify a valid access token", async () => {
    const token = await signAccessToken(userId, jti);
    expect(token).toBeDefined();
    expect(typeof token).toBe("string");

    const payload = await verifyAccessToken(token);
    expect(payload.sub).toBe(userId);
    expect(payload.jti).toBe(jti);
    expect(payload.iss).toBe("collectra-api");
    expect(payload.aud).toBe("collectra-web");
    expect(payload.exp).toBeGreaterThan(payload.iat);
  });

  it("should reject tampered token", async () => {
    const token = await signAccessToken(userId, jti);
    const tampered = token.slice(0, -5) + "XXXXX";

    await expect(verifyAccessToken(tampered)).rejects.toThrow();
  });

  it("should reject token with wrong algorithm", async () => {
    const { SignJWT } = await import("jose");
    const secret = new TextEncoder().encode("wrong-secret-not-32-bytes!!");
    const badToken = await new SignJWT({ sub: userId, jti })
      .setProtectedHeader({ alg: "none" })
      .sign(secret);

    await expect(verifyAccessToken(badToken)).rejects.toThrow();
  });

  it("should throw AuthError with status 401 for invalid token", async () => {
    try {
      await verifyAccessToken("not-a-real-token");
      expect(false).toBe(true);
    } catch (err) {
      const authErr = err as any;
      expect(authErr.statusCode).toBe(401);
      expect(authErr.code).toBe("INVALID_ACCESS_TOKEN");
    }
  });
});