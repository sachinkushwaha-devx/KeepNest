import argon2 from "argon2";
import { createAuthError } from "./auth.types";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export async function hashPassword(password: string): Promise<string> {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw createAuthError(400, "PASSWORD_LENGTH_INVALID", "Password must be between 8 and 128 characters");
  }
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}