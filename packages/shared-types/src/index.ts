export interface BaseEntity {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginationParams {
  page: number;
  limit: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type Environment = "development" | "staging" | "production";

export interface AppConfig {
  env: Environment;
  port: number;
  databaseUrl: string;
}

export * from "./database";