import { SignJWT, jwtVerify } from "jose";
import { config } from "../../config";
import { createAuthError } from "./auth.types";

const JWT_ALG = "HS256";

export interface AccessTokenPayload {
  sub: string;
  jti: string;
}

export async function signAccessToken(userId: string, jti: string): Promise<string> {
  const secret = new TextEncoder().encode(config.jwtSecret);
  return new SignJWT({ sub: userId, jti })
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuer(config.jwtIssuer)
    .setAudience(config.jwtAudience)
    .setExpirationTime(config.jwtExpiresIn)
    .setIssuedAt()
    .sign(secret);
}

export interface VerifiedAccessToken {
  sub: string;
  jti: string;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
}

export async function verifyAccessToken(token: string): Promise<VerifiedAccessToken> {
  const secret = new TextEncoder().encode(config.jwtSecret);
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: [JWT_ALG],
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
    });
    return payload as unknown as VerifiedAccessToken;
  } catch {
    throw createAuthError(401, "INVALID_ACCESS_TOKEN", "Access token is invalid or expired");
  }
}