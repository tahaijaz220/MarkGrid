# MarkGrid Production Deployment Guide

Deploy **MarkGrid** on **Vercel Hobby (Fluid Compute)** + **Clerk (Auth & Google OAuth)** + **Cloudflare R2 Private Bucket (storage + per-user JSON persistence)**.

---

## 1. Clerk Authentication Setup

1. In the **Clerk Dashboard**, configure your production instance and enable **Google OAuth** + **Email** authentication.
2. Add your production domain (e.g. `https://markgrid.vercel.app`) to allowed redirect/origin settings in Clerk.
3. Copy your keys:
   - `VITE_CLERK_PUBLISHABLE_KEY` (client-safe)
   - `CLERK_SECRET_KEY` (server-only — NEVER prefix with `VITE_`)

---

## 2. Cloudflare R2 Private Bucket & CORS Setup

All past paper PDFs, handwritten photo answers, and per-user application JSON records live in a single private Cloudflare R2 bucket (`${userId}/papers/...`, `${userId}/answers/...`, `${userId}/db/*.json`).

1. In **Cloudflare Dashboard → R2 Object Storage**, keep your bucket (`lockedin`) **100% private** (Standard class, no public `r2.dev` domain).
2. Under **Settings → CORS Policy**, add a rule allowing browser & Capacitor uploads/reads:

```json
[
  {
    "AllowedOrigins": [
      "https://<your-vercel-domain>.vercel.app",
      "http://localhost:5173",
      "https://localhost",
      "capacitor://localhost"
    ],
    "AllowedMethods": ["GET", "PUT", "DELETE", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Authorization", "x-amz-*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

3. Use either R2 S3 API credentials (`R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) or an R2 Worker Gateway (`R2_GATEWAY_URL`, `R2_GATEWAY_TOKEN`).

---

## 3. Deploy Frontend + API to Vercel (Fluid Compute)

[`vercel.json`](vercel.json) routes `/api/*` to the Hono entrypoint [`api/[...route].ts`](api/[...route].ts) with Fluid Compute enabled (`maxDuration = 300` in [`api/[...route].ts`](api/[...route].ts)).

1. Link and configure your Vercel project (Build Command: `npm run build`, Output Directory: `dist`).
2. Add Environment Variables in **Vercel Project → Settings → Environment Variables**:
   - **Client-safe (`VITE_*`):**
     - `VITE_API_BASE_URL` = `` (leave empty for same-origin web)
     - `VITE_CLERK_PUBLISHABLE_KEY`
   - **Server-only:**
     - `CLERK_SECRET_KEY`
     - `GEMINI_API_KEY`
     - `GEMINI_MODEL_LITE` = `gemini-3.1-flash-lite`
     - `GEMINI_MODEL_GRADER` = `gemini-3.5-flash`
     - `GEMINI_MODEL_APPEAL` = `gemini-3.5-flash`
     - `R2_ACCOUNT_ID`
     - `R2_BUCKET_NAME` = `lockedin`
     - `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` (or `R2_GATEWAY_URL` / `R2_GATEWAY_TOKEN`)
     - `ALLOWED_ORIGINS` = `https://<your-vercel-domain>.vercel.app,http://localhost:5173,capacitor://localhost,https://localhost`
3. Deploy with `vercel deploy --prod` and verify `GET /api/health` returns `200` with `"storage": "r2-connected"`.
