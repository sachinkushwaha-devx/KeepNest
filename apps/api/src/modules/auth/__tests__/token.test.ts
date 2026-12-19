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
    // Create an unsigned JWT with alg:none header
    const headerB64 = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payloadB64 = Buffer.from(JSON.stringify({ sub: userId, jti })).toString("base64url");
    const signatureB64 = "";
    const badToken = `${headerB64}.${payloadB64}.${signatureB64}`;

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