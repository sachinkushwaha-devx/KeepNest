interface Config {
  port: number;
  nodeEnv: "development" | "staging" | "production";
  databaseUrl: string;
  // Authentication configuration (Phase 3)
  jwtSecret: string;
  jwtExpiresIn: string;
  jwtIssuer: string;
  jwtAudience: string;
  refreshTokenTtlDays: number;
  recoveryWindowSeconds: number;
  cookieSecure: boolean;
  cookieSameSite: "lax" | "strict" | "none";
  cookieDomain: string | undefined;
  frontendUrl: string;
  corsOrigins: string[];
  rateLimitLoginWindowMs: number;
  rateLimitLoginMax: number;
  rateLimitRegisterWindowMs: number;
  rateLimitRegisterMax: number;
  rateLimitRefreshWindowMs: number;
  rateLimitRefreshMax: number;
  recoveryEncryptionKey: Buffer;
}

function requiredEnv(key: string, defaultValue?: string): string {
  const value = process.env[key];
  if (value === undefined) {
    if (!defaultValue) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
    return defaultValue;
  }
  // Treat whitespace-only as missing
  if (value.trim() === "") {
    if (!defaultValue) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
    return defaultValue;
  }
  return value;
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  return value.toLowerCase() === "true";
}

function parseCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

function parse32ByteKey(key: string): Buffer {
  const buf = Buffer.from(key, "hex");
  if (buf.length !== 32) {
    throw new Error(`RECOVERY_ENCRYPTION_KEY must decode to exactly 32 bytes (256 bits) via hex encoding`);
  }
  return buf;
}

export const config: Config = {
  port: parseInt(process.env["PORT"] || "3000", 10),
  nodeEnv: (process.env["NODE_ENV"] || "development") as "development" | "staging" | "production",
  databaseUrl: process.env["DATABASE_URL"] || "mongodb://localhost:27017/monorepo_dev",
  jwtSecret: requiredEnv("JWT_SECRET"),
  jwtExpiresIn: process.env["JWT_EXPIRES_IN"] || "900s",
  jwtIssuer: process.env["JWT_ISSUER"] || "collectra-api",
  jwtAudience: process.env["JWT_AUDIENCE"] || "collectra-web",
  refreshTokenTtlDays: parseInt(process.env["REFRESH_TOKEN_TTL_DAYS"] || "30", 10),
  recoveryWindowSeconds: parseInt(process.env["RECOVERY_WINDOW_SECONDS"] || "30", 10),
  cookieSecure: parseBoolean(process.env["COOKIE_SECURE"], process.env["NODE_ENV"] === "production"),
  cookieSameSite: (process.env["COOKIE_SAME_SITE"] as "lax" | "strict" | "none") || "strict",
  cookieDomain: process.env["COOKIE_DOMAIN"] || undefined,
  frontendUrl: requiredEnv("FRONTEND_URL"),
  corsOrigins: parseCsv(process.env["CORS_ORIGINS"]),
  rateLimitLoginWindowMs: parseInt(process.env["RATE_LIMIT_LOGIN_WINDOW_MS"] || "900000", 10), // 15 min
  rateLimitLoginMax: parseInt(process.env["RATE_LIMIT_LOGIN_MAX"] || "10", 10),
  rateLimitRegisterWindowMs: parseInt(process.env["RATE_LIMIT_REGISTER_WINDOW_MS"] || "900000", 10), // 15 min
  rateLimitRegisterMax: parseInt(process.env["RATE_LIMIT_REGISTER_MAX"] || "5", 10),
  rateLimitRefreshWindowMs: parseInt(process.env["RATE_LIMIT_REFRESH_WINDOW_MS"] || "3600000", 10), // 1 hour
  rateLimitRefreshMax: parseInt(process.env["RATE_LIMIT_REFRESH_MAX"] || "30", 10),
  recoveryEncryptionKey: parse32ByteKey(requiredEnv("RECOVERY_ENCRYPTION_KEY")),
};