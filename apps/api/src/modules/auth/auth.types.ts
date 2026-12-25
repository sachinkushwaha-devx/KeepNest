export type TokenFamilyId = string;
export type RefreshTokenHash = string;
export type AccessToken = string;

export interface AuthTokens {
  accessToken: AccessToken;
  refreshTokenHash: RefreshTokenHash;
  familyId: TokenFamilyId;
}

export interface SessionData {
  userId: string;
  familyId: TokenFamilyId;
  refreshTokenHash: RefreshTokenHash;
  expiresAt: Date;
}

export interface AuthError extends Error {
  statusCode: number;
  code: string;
}

export function createAuthError(statusCode: number, code: string, message: string): AuthError {
  const err = new Error(message) as AuthError;
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export interface RotateRefreshTokenResult {
  newTokenHash: string;
  opaqueToken: string;
  sessionId: string;
}

export interface RecoverRefreshTokenResult {
  opaqueToken: string;
  sessionId: string;
  familyId: string;
}