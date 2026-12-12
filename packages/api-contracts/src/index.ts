import { z } from "zod";
import { PaginatedResponse } from "@monorepo/shared-types";

export const healthCheckResponseSchema = z.object({
  status: z.literal("ok"),
  timestamp: z.string(),
  service: z.string(),
  version: z.string(),
});

export type HealthCheckResponse = z.infer<typeof healthCheckResponseSchema>;

export interface HealthCheckContract {
  response: HealthCheckResponse;
}

export interface PaginatedResponseContract<T> extends PaginatedResponse<T> {}