import { Hono } from "hono";
import { isR2Configured } from "../lib/r2Client.js";

export const healthRoutes = new Hono();

/**
 * GET /api/health
 * Reports service health and Cloudflare R2 persistence readiness.
 */
healthRoutes.get("/", async (c) => {
  const timestamp = new Date().toISOString();

  return c.json({
    status: "ok",
    timestamp,
    storage: isR2Configured() ? "r2-connected" : "local-fallback",
  });
});
