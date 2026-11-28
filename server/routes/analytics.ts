import { Hono } from "hono";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { getUserAnalyticsSourceData } from "../repositories/analyticsRepository.js";
import { buildAnalyticsSnapshot } from "../services/analyticsService.js";

export const analyticsRoutes = new Hono<AuthContext>();

analyticsRoutes.use("*", authMiddleware);

/**
 * GET /api/analytics?subject=all|9702|...
 * Returns Score & Grade Trend, Marks Lost by Gap Type, and Weakest Syllabus Topics.
 */
analyticsRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const subject = c.req.query("subject");

  const source = await getUserAnalyticsSourceData(user.id);
  const analytics = buildAnalyticsSnapshot(source, subject);

  return c.json(analytics);
});
