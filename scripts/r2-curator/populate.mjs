import fs from "node:fs";
import path from "node:path";
import { getR2Gateway, r2Put } from "./env.mjs";
import { SUBJECTS } from "./subjects.mjs";

const STAGING_DIR =
  "C:\\Users\\mekae\\.gemini\\antigravity\\brain\\514e2909-1fcd-425e-8f78-89029d1d3684\\scratch\\r2-staging";
const PDF_CACHE_DIR = path.join(STAGING_DIR, "pdfs");
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
};

const MIN_PDF_BYTES = 10_000;

function isValidPdfBuffer(buf) {
  if (!buf || buf.byteLength <= MIN_PDF_BYTES) return false;
  return (
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d    // -
  );
}

async function downloadAndValidatePdf(url, localPath, retries = 2) {
  if (fs.existsSync(localPath)) {
    const existing = fs.readFileSync(localPath);
    if (isValidPdfBuffer(existing)) {
      return existing;
    }
  }
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        if (attempt === retries) throw new Error(`HTTP ${res.status} for ${url}`);
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!isValidPdfBuffer(bytes)) {
        const preview = Buffer.from(bytes.subarray(0, 60)).toString("utf8").replace(/\s+/g, " ");
        throw new Error(`Invalid PDF (${bytes.byteLength} bytes, preview=${JSON.stringify(preview)}) for ${url}`);
      }
      fs.writeFileSync(localPath, bytes);
      return bytes;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
}

async function verifyRemotePdfMagic(url, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { ...HEADERS, Range: "bytes=0-15" },
      });
      if (res.status === 206 || res.status === 200) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (
          bytes.byteLength >= 5 &&
          bytes[0] === 0x25 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x44 &&
          bytes[3] === 0x46 &&
          bytes[4] === 0x2d
        ) {
          return true;
        }
        return false;
      }
      if (res.status === 404) return false;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    } catch {
      if (attempt === retries) return false;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  return false;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const results = new Array(items.length);
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

async function main() {
  fs.mkdirSync(PDF_CACHE_DIR, { recursive: true });
  const discoveredPath = path.join(STAGING_DIR, "discovered.json");
  if (!fs.existsSync(discoveredPath)) {
    throw new Error(`Missing ${discoveredPath}. Run discover.mjs first.`);
  }
  const discovered = JSON.parse(fs.readFileSync(discoveredPath, "utf8"));
  const gw = getR2Gateway();

  const catalogPapers = [];
  const skipped = [];
  let uploadedBytes = 0;
  let uploadedFiles = 0;

  // 1. Process local 9702_s26_qp_22.pdf and 9702_s26_ms_22.pdf
  const localQpPath = path.resolve(process.cwd(), "paper", "9702_s26_qp_22.pdf");
  const localMsPath = path.resolve(process.cwd(), "paper", "9702_s26_ms_22.pdf");
  const localQpBytes = new Uint8Array(fs.readFileSync(localQpPath));
  const localMsBytes = new Uint8Array(fs.readFileSync(localMsPath));
  if (!isValidPdfBuffer(localQpBytes) || !isValidPdfBuffer(localMsBytes)) {
    throw new Error("Local 9702_s26 PDFs failed %PDF- integrity check");
  }
  const localQpKey = "catalog/9702/2026/m_j/9702_s26_qp_22.pdf";
  const localMsKey = "catalog/9702/2026/m_j/9702_s26_ms_22.pdf";
  await r2Put(gw, localQpKey, localQpBytes, "application/pdf");
  await r2Put(gw, localMsKey, localMsBytes, "application/pdf");
  uploadedBytes += localQpBytes.byteLength + localMsBytes.byteLength;
  uploadedFiles += 2;
  catalogPapers.push({
    id: "9702-2026-m_j-22",
    subjectCode: "9702",
    subjectName: "Physics",
    paperCode: "9702/22/M/J/26",
    paperNumber: "2",
    paperType: "structured",
    year: 2026,
    session: "m_j",
    sessionLabel: "May/June",
    variant: "22",
    qpObjectKey: localQpKey,
    msObjectKey: localMsKey,
    cachedInR2: true,
    sourceQpUrl: null,
    sourceMsUrl: null,
    qpSizeBytes: localQpBytes.byteLength,
    msSizeBytes: localMsBytes.byteLength,
    totalMarks: 60,
    durationMinutes: 75,
  });
  console.log("[populate] Uploaded local 9702/22/M/J/26 pair to R2.");

  // 2. Flatten cached candidates & on-demand candidates
  const allCached = [];
  const allOnDemand = [];
  for (const sub of discovered.subjects) {
    for (const p of sub.cachedCandidates) allCached.push(p);
    for (const p of sub.onDemandCandidates) allOnDemand.push(p);
  }

  console.log(`[populate] Processing ${allCached.length} cached pairs (download + %PDF- check + R2 PUT)...`);
  await runPool(allCached, 4, async (p, idx) => {
    try {
      const qpLocal = path.join(PDF_CACHE_DIR, p.qpFilename);
      const msLocal = path.join(PDF_CACHE_DIR, p.msFilename);
      const [qpBytes, msBytes] = await Promise.all([
        downloadAndValidatePdf(p.sourceQpUrl, qpLocal),
        downloadAndValidatePdf(p.sourceMsUrl, msLocal),
      ]);
      await Promise.all([
        r2Put(gw, p.qpObjectKey, qpBytes, "application/pdf"),
        r2Put(gw, p.msObjectKey, msBytes, "application/pdf"),
      ]);
      uploadedBytes += qpBytes.byteLength + msBytes.byteLength;
      uploadedFiles += 2;
      catalogPapers.push({
        id: p.id,
        subjectCode: p.subjectCode,
        subjectName: p.subjectName,
        paperCode: p.paperCode,
        paperNumber: p.paperNumber,
        paperType: p.paperType,
        year: p.year,
        session: p.session,
        sessionLabel: p.sessionLabel,
        variant: p.variant,
        qpObjectKey: p.qpObjectKey,
        msObjectKey: p.msObjectKey,
        cachedInR2: true,
        sourceQpUrl: p.sourceQpUrl,
        sourceMsUrl: p.sourceMsUrl,
        qpSizeBytes: qpBytes.byteLength,
        msSizeBytes: msBytes.byteLength,
        totalMarks: p.totalMarks,
        durationMinutes: p.durationMinutes,
      });
      if ((idx + 1) % 10 === 0 || idx + 1 === allCached.length) {
        console.log(
          `[populate] Cached progress: ${idx + 1}/${allCached.length} pairs (${(uploadedBytes / 1024 / 1024).toFixed(2)} MB uploaded)`,
        );
      }
    } catch (err) {
      console.warn(`[populate] Skipping cached ${p.id}: ${err.message}`);
      skipped.push({ id: p.id, kind: "cached", reason: err.message });
    }
  });

  console.log(`[populate] Verifying %PDF- magic bytes for ${allOnDemand.length} on-demand pairs...`);
  await runPool(allOnDemand, 6, async (p) => {
    const [qpMagic, msMagic] = await Promise.all([
      verifyRemotePdfMagic(p.sourceQpUrl),
      verifyRemotePdfMagic(p.sourceMsUrl),
    ]);
    if (!qpMagic || !msMagic) {
      console.warn(`[populate] Skipping on-demand ${p.id}: qpMagic=${qpMagic}, msMagic=${msMagic}`);
      skipped.push({ id: p.id, kind: "on_demand", reason: `qpMagic=${qpMagic}, msMagic=${msMagic}` });
      return;
    }
    catalogPapers.push({
      id: p.id,
      subjectCode: p.subjectCode,
      subjectName: p.subjectName,
      paperCode: p.paperCode,
      paperNumber: p.paperNumber,
      paperType: p.paperType,
      year: p.year,
      session: p.session,
      sessionLabel: p.sessionLabel,
      variant: p.variant,
      qpObjectKey: p.qpObjectKey,
      msObjectKey: p.msObjectKey,
      cachedInR2: false,
      sourceQpUrl: p.sourceQpUrl,
      sourceMsUrl: p.sourceMsUrl,
      qpSizeBytes: p.qpSizeBytes,
      msSizeBytes: p.msSizeBytes,
      totalMarks: p.totalMarks,
      durationMinutes: p.durationMinutes,
    });
  });

  // Deduplicate by id just in case, and sort deterministically
  const byId = new Map();
  for (const p of catalogPapers) {
    byId.set(p.id, p);
  }
  const finalPapers = Array.from(byId.values()).sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (a.subjectCode !== b.subjectCode) return a.subjectCode.localeCompare(b.subjectCode);
    return a.paperCode.localeCompare(b.paperCode);
  });

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    bucket: "lockedin",
    subjects: SUBJECTS.map((s) => ({ code: s.code, name: s.name })),
    papers: finalPapers,
  };

  const manifestJson = JSON.stringify(manifest, null, 2);
  const manifestPath = path.join(STAGING_DIR, "catalog-index.json");
  fs.writeFileSync(manifestPath, manifestJson, "utf8");
  fs.writeFileSync(
    path.join(STAGING_DIR, "populate-report.json"),
    JSON.stringify({ uploadedFiles, uploadedBytes, skipped }, null, 2),
    "utf8",
  );

  await r2Put(gw, "catalog/index.json", Buffer.from(manifestJson, "utf8"), "application/json");
  console.log(`\n[populate] Uploaded catalog/index.json (${manifestJson.length} bytes).`);
  console.log(
    `[populate] Total papers in catalog: ${finalPapers.length}, PDFs uploaded: ${uploadedFiles}, PDF bytes uploaded: ${uploadedBytes} (${(uploadedBytes / 1024 / 1024).toFixed(2)} MB), skipped: ${skipped.length}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
