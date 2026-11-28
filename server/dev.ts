import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { getServerPort } from "./config/env.js";

// Load local .env automatically during development when present
if (existsSync(".env") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env");
}

const port = getServerPort();

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`MarkGrid API listening on http://127.0.0.1:${info.port}`);
  },
);
