import { Router } from "express";
import { healthCheckResponseSchema } from "@monorepo/api-contracts";

const router: Router = Router();

router.get("/health", (_req, res) => {
  const response = healthCheckResponseSchema.parse({
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "@monorepo/api",
    version: "1.0.0",
  });
  res.json(response);
});

export { router as healthRouter };