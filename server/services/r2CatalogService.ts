import { z } from "zod";
import {
  getR2BucketName,
  isR2Configured,
  r2GetObject,
  r2HeadObject,
  r2PutObject,
} from "../lib/r2Client.js";
import { AppError } from "../lib/errors.js";

export interface CatalogSubject {
  code: string;
  name: string;
}

export interface CatalogPaper {
  id: string;
  subjectCode: string;
  subjectName: string;
  paperCode: string;
  paperNumber: string;
  paperType: "mcq" | "structured";
  year: number;
  session: "m_j" | "o_n" | "f_m";
  sessionLabel: string;
  variant: string;
  qpObjectKey: string;
  msObjectKey: string;
  cachedInR2: boolean;
  sourceQpUrl?: string | null;
  sourceMsUrl?: string | null;
  qpSizeBytes?: number;
  msSizeBytes?: number;
  totalMarks: number;
  durationMinutes: number;
}

export interface CatalogManifest {
  version: number;
  generatedAt: string;
  bucket: string;
  subjects: CatalogSubject[];
  papers: CatalogPaper[];
}

export interface CatalogFilters {
  subject?: string;
  year?: number;
  session?: string;
  variant?: string;
  paperType?: "mcq" | "structured";
  cacheState?: "all" | "cached" | "on_demand";
  q?: string;
}

const CatalogPaperSchema = z.object({
  id: z.string().min(1),
  subjectCode: z.string().min(1),
  subjectName: z.string().min(1),
  paperCode: z.string().min(1),
  paperNumber: z.string().default("1"),
  paperType: z.enum(["mcq", "structured"]),
  year: z.number().int(),
  session: z.enum(["m_j", "o_n", "f_m"]),
  sessionLabel: z.string(),
  variant: z.string().min(1),
  qpObjectKey: z.string().min(1),
  msObjectKey: z.string().min(1),
  cachedInR2: z.boolean().default(true),
  sourceQpUrl: z.string().nullable().optional(),
  sourceMsUrl: z.string().nullable().optional(),
  qpSizeBytes: z.number().optional(),
  msSizeBytes: z.number().optional(),
  totalMarks: z.number().int().positive().default(60),
  durationMinutes: z.number().int().positive().default(75),
});

const CatalogManifestSchema = z.object({
  version: z.number().default(1),
  generatedAt: z.string().default(() => new Date().toISOString()),
  bucket: z.string().default("lockedin"),
  subjects: z
    .array(
      z.object({
        code: z.string(),
        name: z.string(),
      }),
    )
    .default([]),
  papers: z.array(CatalogPaperSchema).default([]),
});

const CATALOG_INDEX_KEY = "catalog/index.json";
const MANIFEST_TTL_MS = 5 * 60_000;
const MIN_PDF_BYTES = 10_000;
export const R2_FREE_TIER_STORAGE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
export const R2_CATALOG_SAFETY_CAP_BYTES = 8 * 1024 * 1024 * 1024; // 8 GB ceiling (2 GB headroom for user uploads)

let cachedManifest: { data: CatalogManifest; loadedAt: number } | null = null;
const inFlightCacheJobs = new Map<string, Promise<CatalogPaper>>();

type CatalogLoaderForTesting = () => Promise<CatalogManifest | null>;
let testManifestLoader: CatalogLoaderForTesting | null = null;

export function setCatalogManifestLoaderForTesting(loader: CatalogLoaderForTesting | null): void {
  testManifestLoader = loader;
  cachedManifest = null;
}

export function clearCatalogMemoryCache(): void {
  cachedManifest = null;
}

function createEmptyManifest(): CatalogManifest {
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    bucket: getR2BucketName(),
    subjects: [],
    papers: [],
  };
}

function isValidPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < MIN_PDF_BYTES) return false;
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

export async function loadCatalogManifest(forceRefresh = false): Promise<CatalogManifest> {
  if (testManifestLoader) {
    const mocked = await testManifestLoader();
    return mocked ?? createEmptyManifest();
  }

  if (!forceRefresh && cachedManifest && Date.now() - cachedManifest.loadedAt < MANIFEST_TTL_MS) {
    return cachedManifest.data;
  }

  if (!isR2Configured()) {
    return createEmptyManifest();
  }

  const obj = await r2GetObject(CATALOG_INDEX_KEY);
  if (!obj || obj.bytes.byteLength === 0) {
    return createEmptyManifest();
  }

  try {
    const rawJson = Buffer.from(obj.bytes).toString("utf8");
    const parsed = CatalogManifestSchema.parse(JSON.parse(rawJson));
    cachedManifest = {
      data: parsed,
      loadedAt: Date.now(),
    };
    return parsed;
  } catch (err) {
    console.warn("Failed to parse catalog/index.json from R2:", err);
    return createEmptyManifest();
  }
}

export function buildCatalogFacets(papers: CatalogPaper[]) {
  const subjectMap = new Map<string, { code: string; name: string; count: number; cachedCount: number }>();
  const yearSet = new Set<number>();
  const variantSet = new Set<string>();
  const sessionMap = new Map<string, string>();

  for (const p of papers) {
    const existing = subjectMap.get(p.subjectCode);
    if (existing) {
      existing.count += 1;
      if (p.cachedInR2) existing.cachedCount += 1;
    } else {
      subjectMap.set(p.subjectCode, {
        code: p.subjectCode,
        name: p.subjectName,
        count: 1,
        cachedCount: p.cachedInR2 ? 1 : 0,
      });
    }
    yearSet.add(p.year);
    variantSet.add(p.variant);
    sessionMap.set(p.session, p.sessionLabel);
  }

  return {
    subjects: Array.from(subjectMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    years: Array.from(yearSet).sort((a, b) => b - a),
    variants: Array.from(variantSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    sessions: Array.from(sessionMap.entries()).map(([value, label]) => ({ value, label })),
  };
}

export function filterCatalogPapers(manifest: CatalogManifest, filters: CatalogFilters) {
  const allPapers = manifest.papers;
  const facets = buildCatalogFacets(allPapers);

  let filtered = allPapers;

  if (filters.subject && filters.subject !== "all") {
    const subLower = filters.subject.toLowerCase();
    filtered = filtered.filter(
      (p) => p.subjectCode.toLowerCase() === subLower || p.subjectName.toLowerCase() === subLower,
    );
  }

  if (filters.year && Number.isFinite(filters.year)) {
    filtered = filtered.filter((p) => p.year === filters.year);
  }

  if (filters.session && filters.session !== "all") {
    filtered = filtered.filter((p) => p.session === filters.session);
  }

  if (filters.variant && filters.variant !== "all") {
    filtered = filtered.filter((p) => p.variant === filters.variant);
  }

  if (filters.paperType) {
    filtered = filtered.filter((p) => p.paperType === filters.paperType);
  }

  if (filters.cacheState === "cached") {
    filtered = filtered.filter((p) => p.cachedInR2);
  } else if (filters.cacheState === "on_demand") {
    filtered = filtered.filter((p) => !p.cachedInR2);
  }

  if (filters.q && filters.q.trim()) {
    const needle = filters.q.trim().toLowerCase();
    filtered = filtered.filter(
      (p) =>
        p.paperCode.toLowerCase().includes(needle) ||
        p.subjectName.toLowerCase().includes(needle) ||
        p.subjectCode.toLowerCase().includes(needle) ||
        p.variant.toLowerCase().includes(needle) ||
        String(p.year).includes(needle) ||
        p.sessionLabel.toLowerCase().includes(needle),
    );
  }

  // Sort newest year first, then subject name, then variant
  filtered = [...filtered].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (a.subjectName !== b.subjectName) return a.subjectName.localeCompare(b.subjectName);
    return a.variant.localeCompare(b.variant, undefined, { numeric: true });
  });

  const cachedCount = allPapers.filter((p) => p.cachedInR2).length;
  const onDemandCount = allPapers.length - cachedCount;
  const cachedBytes = allPapers.reduce(
    (sum, p) => sum + (p.cachedInR2 ? (p.qpSizeBytes ?? 0) + (p.msSizeBytes ?? 0) : 0),
    0,
  );

  return {
    bucket: manifest.bucket || getR2BucketName(),
    generatedAt: manifest.generatedAt,
    totalCount: allPapers.length,
    cachedCount,
    onDemandCount,
    storageUsage: {
      cachedBytes,
      safetyCapBytes: R2_CATALOG_SAFETY_CAP_BYTES,
      freeTierLimitBytes: R2_FREE_TIER_STORAGE_BYTES,
      percentOfFreeTier: Number(((cachedBytes / R2_FREE_TIER_STORAGE_BYTES) * 100).toFixed(2)),
    },
    facets,
    papers: filtered,
  };
}

async function downloadAndValidatePdf(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new AppError(502, "UPSTREAM_PDF_ERROR", `Upstream paper fetch failed (${res.status}) for ${url}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!isValidPdfBytes(bytes)) {
    throw new AppError(502, "INVALID_PDF", `Upstream response was not a valid PDF document for ${url}`);
  }
  return bytes;
}

/**
 * Hybrid Lazy-Cache Engine:
 * - If both QP & MS already live in `lockedin` R2, returns immediately.
 * - If the catalog entry is an on-demand archive (`cachedInR2: false`), downloads QP + MS
 *   from its verified upstream URL once, validates `%PDF-`, uploads both to `lockedin` R2,
 *   and updates `catalog/index.json` so every subsequent read is served directly from R2.
 */
export async function ensureCatalogPaperInR2(
  catalogId: string,
  options?: { forceVerify?: boolean },
): Promise<CatalogPaper> {
  const existingJob = inFlightCacheJobs.get(catalogId);
  if (existingJob) {
    return existingJob;
  }

  const job = (async () => {
    const manifest = await loadCatalogManifest();
    const index = manifest.papers.findIndex((p) => p.id === catalogId);
    if (index === -1) {
      throw new AppError(404, "NOT_FOUND", `Catalog paper '${catalogId}' not found`);
    }

    const paper = manifest.papers[index]!;
    if (!isR2Configured()) {
      return paper;
    }

    // Fast path: pre-populated / already-cached papers avoid extra HEAD operations on R2/Workers
    if (paper.cachedInR2 && !options?.forceVerify) {
      return paper;
    }

    // Check independently in case objects exist even though manifest flag was false
    const [qpHead, msHead] = await Promise.all([
      r2HeadObject(paper.qpObjectKey),
      r2HeadObject(paper.msObjectKey),
    ]);

    const currentCachedBytes = manifest.papers.reduce(
      (sum, p) => sum + (p.cachedInR2 ? (p.qpSizeBytes ?? 0) + (p.msSizeBytes ?? 0) : 0),
      0,
    );

    let qpSize = qpHead.size;
    let msSize = msHead.size;

    if (!qpHead.exists || !msHead.exists) {
      if (currentCachedBytes >= R2_CATALOG_SAFETY_CAP_BYTES) {
        throw new AppError(
          507,
          "R2_FREE_TIER_CAP_REACHED",
          "Catalog R2 storage safety ceiling (8 GB / 10 GB free tier) reached; cannot cache additional papers.",
        );
      }
    }

    if (!qpHead.exists) {
      if (!paper.sourceQpUrl) {
        throw new AppError(404, "NOT_FOUND", `Question Paper missing from R2 and no source URL configured`);
      }
      const qpBytes = await downloadAndValidatePdf(paper.sourceQpUrl);
      await r2PutObject(paper.qpObjectKey, qpBytes, "application/pdf");
      qpSize = qpBytes.byteLength;
    }

    if (!msHead.exists) {
      if (!paper.sourceMsUrl) {
        throw new AppError(404, "NOT_FOUND", `Mark Scheme missing from R2 and no source URL configured`);
      }
      const msBytes = await downloadAndValidatePdf(paper.sourceMsUrl);
      await r2PutObject(paper.msObjectKey, msBytes, "application/pdf");
      msSize = msBytes.byteLength;
    }

    const updatedPaper: CatalogPaper = {
      ...paper,
      cachedInR2: true,
      qpSizeBytes: qpSize || paper.qpSizeBytes,
      msSizeBytes: msSize || paper.msSizeBytes,
    };

    // Update manifest in memory and persist to R2
    manifest.papers[index] = updatedPaper;
    manifest.generatedAt = new Date().toISOString();
    cachedManifest = {
      data: manifest,
      loadedAt: Date.now(),
    };

    try {
      await r2PutObject(CATALOG_INDEX_KEY, JSON.stringify(manifest, null, 2), "application/json");
    } catch (err) {
      console.warn("Failed to persist updated catalog/index.json after lazy cache:", err);
    }

    return updatedPaper;
  })();

  inFlightCacheJobs.set(catalogId, job);
  try {
    return await job;
  } finally {
    inFlightCacheJobs.delete(catalogId);
  }
}

export async function extractPdfPagesFromBuffer(bytes: Uint8Array, maxPages = 16): Promise<string[]> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
    const pageCount = Math.min(doc.numPages, maxPages);
    const pages: string[] = [];
    for (let p = 1; p <= pageCount; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const joined = tc.items
        .map((it) => ("str" in it ? it.str : ""))
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      pages.push(joined);
    }
    return pages;
  } catch (err) {
    console.warn("PDF text extraction fallback triggered:", err);
    return [];
  }
}
