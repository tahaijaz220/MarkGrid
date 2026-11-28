import type { Context, MiddlewareHandler } from "hono";
import { verifyToken } from "@clerk/backend";
import { formatErrorEnvelope } from "../lib/errors.js";

export interface AuthUser {
  id: string;
  email?: string;
}

export type AuthContext = {
  Variables: {
    user: AuthUser;
  };
};

export const authMiddleware: MiddlewareHandler<AuthContext> = async (c, next) => {
  const authHeader = c.req.header("Authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json(
      formatErrorEnvelope("UNAUTHORIZED", "Missing or malformed Authorization header"),
      401,
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return c.json(
      formatErrorEnvelope("UNAUTHORIZED", "Empty authentication token provided"),
      401,
    );
  }

  // 1. Support test environment tokens for unit/integration testing
  if (process.env.NODE_ENV === "test" && token.startsWith("test-token-")) {
    if (token === "test-token-invalid") {
      return c.json(
        formatErrorEnvelope("UNAUTHORIZED", "Invalid or expired token"),
        401,
      );
    }

    const testUserId = token.startsWith("test-token-user-")
      ? token.replace("test-token-user-", "")
      : "test-user-001";

    c.set("user", {
      id: testUserId,
      email: `${testUserId}@example.com`,
    });
    return next();
  }

  // 2. Validate Clerk session JWT via @clerk/backend
  const clerkSecretKey = process.env.CLERK_SECRET_KEY;
  if (!clerkSecretKey) {
    return c.json(
      formatErrorEnvelope(
        "CONFIG_ERROR",
        "Clerk server credentials not configured on server",
      ),
      500,
    );
  }

  try {
    const payload = await verifyToken(token, {
      secretKey: clerkSecretKey,
    });

    if (!payload?.sub) {
      return c.json(
        formatErrorEnvelope("UNAUTHORIZED", "Invalid or expired session token"),
        401,
      );
    }

    const emailClaim =
      typeof payload.email === "string"
        ? payload.email
        : typeof (payload as Record<string, unknown>).primary_email === "string"
          ? ((payload as Record<string, unknown>).primary_email as string)
          : undefined;

    c.set("user", {
      id: payload.sub,
      email: emailClaim,
    });

    return next();
  } catch (err) {
    console.error("Clerk JWT verification failure:", err);
    return c.json(
      formatErrorEnvelope("UNAUTHORIZED", "Authentication verification failed"),
      401,
    );
  }
};

export function getAuthenticatedUser(c: Context<AuthContext>): AuthUser {
  const user = c.get("user");
  if (!user) {
    throw new Error("No authenticated user in context");
  }
  return user;
}
