const DEFAULT_ORIGINS = [
  "http://localhost:5173",
  "capacitor://localhost",
  "https://localhost",
];

export function getAllowedOrigins(): string[] {
  const configured = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const vercelUrl = process.env.VERCEL_URL
    ? [`https://${process.env.VERCEL_URL}`]
    : [];

  const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
    : [];

  return Array.from(
    new Set([
      ...DEFAULT_ORIGINS,
      ...configured,
      ...vercelUrl,
      ...vercelProdUrl,
    ]),
  );
}

export function getServerPort(): number {
  const parsed = Number(process.env.PORT ?? "3001");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3001;
}
