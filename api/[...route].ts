import { app } from "../server/app.js";

export const config = {
  runtime: "nodejs",
};

export const maxDuration = 300;

export default {
  fetch(request: Request): Promise<Response> | Response {
    return app.fetch(request);
  },
};
