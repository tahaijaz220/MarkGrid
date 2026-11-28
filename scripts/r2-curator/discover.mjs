import fs from "node:fs";
import path from "node:path";
import { SUBJECTS, SESSIONS, UPLOAD_BASE, buildPaperMetadata } from "./subjects.mjs";

const STAGING_DIR =
  "C:\\Users\\mekae\\.gemini\\antigravity\\brain\\514e2909-1fcd-425e-8f78-89029d1d3684\\scratch\\r2-staging";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
};

const MIN_PDF_BYTES = 10_000;

async function probePdfHead(url, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { method: "HEAD", headers: HEADERS });
      if (res.status === 200) {
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        const len = Number(res.headers.get("content-length") || "0");
        if (ct.includes("pdf") && len > MIN_PDF_BYTES) {
          return { ok: true, size: len, contentType: ct };
        }
        return { ok: false, status: res.status, reason: `ct=${ct},len=${len}` };
      }
      if (res.status === 404) {
        return { ok: false, status: 404 };
      }
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      return { ok: false, status: res.status };
    } catch (err) {
      if (attempt === retries) return { ok: false, status: 0, reason: String(err) };
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  return { ok: false, status: 0 };
}

/**
 * Also scrapes PapaCambridge directory listing HTML for a subject/year/session
 * so we never miss papers with unexpected variant numbers.
 */
async function scrapeSessionListing(subject, yy, sessionLetter) {
  const year = 2000 + Number(yy);
  const sess = SESSIONS[sessionLetter];
  const urlsToTry = [
    `https://pastpapers.papacambridge.com/papers/caie/as-and-a-level-${subject.slug}-${year}-${sess.slug}`,
    `https://pastpapers.papacambridge.com/papers/caie/as-and-a-level-${subject.slug}-${year}-${sess.slug === "feb-march" ? "march" : sess.slug}`,
  ];

  const found = new Set();
  for (const pageUrl of urlsToTry) {
    try {
      const res = await fetch(pageUrl, { headers: HEADERS });
      if (!res.ok) continue;
      const html = await res.text();
      const regex = new RegExp(`${subject.code}_${sessionLetter}${yy}_(qp|ms)_(\\d{2})\\.pdf`, "gi");
      for (const m of html.matchAll(regex)) {
        found.add(m[2]);
      }
      if (found.size > 0) break;
    } catch {
      // ignore and fall back to probe
    }
  }
  return Array.from(found);
}

async function discoverForSubject(subject) {
  const cachedTarget = subject.code === "9702" ? 9 : 9; // +1 local s26 => 10 for Physics
  const onDemandTarget = 6;

  // Years 24, 23, 22 for R2 pre-population
  const cachedSlots = [
    { yy: "24", sessions: ["s", "w", "m"] },
    { yy: "23", sessions: ["s", "w", "m"] },
    { yy: "22", sessions: ["s", "w", "m"] },
  ];

  // Years 21, 20 for on-demand lazy cache
  const onDemandSlots = [
    { yy: "21", sessions: ["s", "w", "m"] },
    { yy: "20", sessions: ["s", "w", "m"] },
  ];

  const cachedCandidates = [];
  const onDemandCandidates = [];
  const unavailable = [];

  async function collectFromSlots(slots, targetCount, bucket) {
    const seenIds = new Set();
    // Spread across years first: round-robin by year so we get multi-year coverage
    const slotPairs = [];
    for (const s of slots) {
      for (const sess of s.sessions) {
        slotPairs.push({ yy: s.yy, sessionLetter: sess });
      }
    }

    // Order so we sample 24_s, 23_s, 22_s, 24_w, 23_w, 22_w, ...
    const maxSessions = Math.max(...slots.map((s) => s.sessions.length));
    const orderedSlots = [];
    for (let si = 0; si < maxSessions; si++) {
      for (const s of slots) {
        if (s.sessions[si]) {
          orderedSlots.push({ yy: s.yy, sessionLetter: s.sessions[si] });
        }
      }
    }

    // Limit per (year, session) so we get diverse years & sessions
    const maxPerSlot = 3;

    for (const { yy, sessionLetter } of orderedSlots) {
      if (bucket.length >= targetCount) break;

      // Scrape session page first to discover exact available variants; merge with default probe list
      const scrapedVariants = await scrapeSessionListing(subject, yy, sessionLetter);
      const variantPool = Array.from(
        new Set([
          ...subject.variants.filter((v) => scrapedVariants.includes(v)),
          ...scrapedVariants,
          ...subject.variants,
        ]),
      );

      let slotHits = 0;
      for (const variant of variantPool) {
        if (bucket.length >= targetCount || slotHits >= maxPerSlot) break;
        // Skip Paper 3 practical/non-MCQ science labs if not in paperMeta unless needed
        const paperNum = variant[0];
        if (!subject.paperMeta[paperNum]) continue;

        const meta = buildPaperMetadata(subject, sessionLetter, yy, variant);
        if (seenIds.has(meta.id)) continue;

        const [qpHead, msHead] = await Promise.all([
          probePdfHead(meta.sourceQpUrl),
          probePdfHead(meta.sourceMsUrl),
        ]);

        if (qpHead.ok && msHead.ok) {
          seenIds.add(meta.id);
          bucket.push({
            ...meta,
            qpSizeBytes: qpHead.size,
            msSizeBytes: msHead.size,
          });
          slotHits++;
        } else {
          unavailable.push({
            id: meta.id,
            qpOk: qpHead.ok,
            qpStatus: qpHead.status ?? null,
            msOk: msHead.ok,
            msStatus: msHead.status ?? null,
            qpUrl: meta.sourceQpUrl,
            msUrl: meta.sourceMsUrl,
          });
        }
      }
    }
  }

  await collectFromSlots(cachedSlots, cachedTarget, cachedCandidates);
  await collectFromSlots(onDemandSlots, onDemandTarget, onDemandCandidates);

  return {
    code: subject.code,
    name: subject.name,
    cachedCandidates,
    onDemandCandidates,
    unavailableSample: unavailable.slice(0, 10),
    unavailableCount: unavailable.length,
  };
}

async function main() {
  const results = [];
  // Run 3 subjects concurrently to stay polite and fast
  const concurrency = 3;
  let idx = 0;

  async function worker() {
    while (idx < SUBJECTS.length) {
      const subject = SUBJECTS[idx++];
      console.log(`[discover] Probing ${subject.code} ${subject.name}...`);
      const res = await discoverForSubject(subject);
      results.push(res);
      console.log(
        `[discover] ${subject.code} ${subject.name}: cached=${res.cachedCandidates.length}, onDemand=${res.onDemandCandidates.length}, unavailableProbed=${res.unavailableCount}`,
      );
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  results.sort((a, b) => a.code.localeCompare(b.code));

  const outPath = path.join(STAGING_DIR, "discovered.json");
  fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), subjects: results }, null, 2));
  console.log(`\nSaved discovery results to ${outPath}`);

  let totalCached = 0;
  let totalOnDemand = 0;
  let totalBytes = 0;
  for (const s of results) {
    totalCached += s.cachedCandidates.length;
    totalOnDemand += s.onDemandCandidates.length;
    const b = s.cachedCandidates.reduce((acc, p) => acc + p.qpSizeBytes + p.msSizeBytes, 0);
    totalBytes += b;
    console.log(
      `  ${s.code} ${s.name.padEnd(20)} | cached=${String(s.cachedCandidates.length).padStart(2)} | onDemand=${String(s.onDemandCandidates.length).padStart(2)} | estR2MB=${(b / 1024 / 1024).toFixed(2)} MB`,
    );
  }
  console.log(
    `\nTOTAL discovered: cached=${totalCached} (+1 local 9702_s26 = ${totalCached + 1}), onDemand=${totalOnDemand}, estR2Total=${(totalBytes / 1024 / 1024).toFixed(2)} MB`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
