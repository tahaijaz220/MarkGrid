import { Hono } from "hono";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { getUserAnalyticsSourceData } from "../repositories/analyticsRepository.js";
import { buildMistakeVault } from "../services/analyticsService.js";

export const vaultRoutes = new Hono<AuthContext>();

vaultRoutes.use("*", authMiddleware);

/**
 * GET /api/vault?subject=...&topic=...&gap=...&q=...
 * Returns the searchable, filterable Mistake Vault ledger of lost-mark questions.
 */
vaultRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const subject = c.req.query("subject");
  const topic = c.req.query("topic");
  const gapCategory = c.req.query("gap");
  const search = c.req.query("q");

  const source = await getUserAnalyticsSourceData(user.id);
  const vault = buildMistakeVault(source, {
    subject,
    topic,
    gapCategory,
    search,
  });

  return c.json(vault);
});
