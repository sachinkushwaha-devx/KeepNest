interface Config {
  port: number;
  nodeEnv: "development" | "staging" | "production";
  databaseUrl: string;
}

export const config: Config = {
  port: parseInt(process.env["PORT"] || "3000", 10),
  nodeEnv: (process.env["NODE_ENV"] || "development") as "development" | "staging" | "production",
  databaseUrl: process.env["DATABASE_URL"] || "mongodb://localhost:27017/monorepo_dev",
};