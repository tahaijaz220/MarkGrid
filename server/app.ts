import { Hono } from "hono";
import { cors } from "hono/cors";
import { ZodError } from "zod";
import { getAllowedOrigins } from "./config/env.js";
import { AppError, formatErrorEnvelope } from "./lib/errors.js";
import { healthRoutes } from "./routes/health.js";
import { storageRoutes } from "./routes/storage.js";
import { subjectRoutes } from "./routes/subjects.js";
import { paperRoutes } from "./routes/papers.js";
import { attemptRoutes } from "./routes/attempts.js";
import { responseRoutes } from "./routes/responses.js";
import { analyticsRoutes } from "./routes/analytics.js";
import { vaultRoutes } from "./routes/vault.js";
import { redemptionRoutes } from "./routes/redemption.js";
import { usageRoutes } from "./routes/usage.js";
import { catalogRoutes } from "./routes/catalog.js";
import { profileRoutes } from "./routes/profile.js";

export function createApp() {
  const app = new Hono().basePath("/api");

  app.use(
    "*",
    cors({
      origin: (origin) => {
        if (!origin) return undefined;
        const allowed = getAllowedOrigins();
        return allowed.includes(origin) ? origin : undefined;
      },
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      maxAge: 86400,
    }),
  );

  app.route("/health", healthRoutes);
  app.route("/storage", storageRoutes);
  app.route("/subjects", subjectRoutes);
  app.route("/papers", paperRoutes);
  app.route("/attempts", attemptRoutes);
  app.route("/responses", responseRoutes);
  app.route("/analytics", analyticsRoutes);
  app.route("/vault", vaultRoutes);
  app.route("/redemption", redemptionRoutes);
  app.route("/usage", usageRoutes);
  app.route("/catalog", catalogRoutes);
  app.route("/profile", profileRoutes);

  app.notFound((c) => {
    return c.json(
      formatErrorEnvelope(
        "NOT_FOUND",
        `Route ${c.req.method} ${c.req.path} not found`,
      ),
      404,
    );
  });

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(
        formatErrorEnvelope(err.code, err.message, err.details),
        err.status,
      );
    }

    if (err instanceof ZodError) {
      return c.json(
        formatErrorEnvelope(
          "VALIDATION_ERROR",
          "Invalid request payload",
          err.flatten(),
        ),
        400,
      );
    }

    console.error("Unhandled API error:", err);
    return c.json(
      formatErrorEnvelope("INTERNAL_ERROR", "An unexpected error occurred"),
      500,
    );
  });

  return app;
}

export const app = createApp();
