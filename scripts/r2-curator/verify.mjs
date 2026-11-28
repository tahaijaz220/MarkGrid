import { getR2Gateway, r2ListAll } from "./env.mjs";

async function main() {
  const gw = getR2Gateway();
  const objects = await r2ListAll(gw, "catalog/");
  const objectMap = new Map(objects.map((o) => [o.key, o]));

  const idxRes = await fetch(`${gw.url}/object?key=${encodeURIComponent("catalog/index.json")}`, {
    headers: { Authorization: `Bearer ${gw.token}` },
  });
  if (!idxRes.ok) {
    throw new Error(`Failed to fetch catalog/index.json from R2: ${idxRes.status}`);
  }
  const manifest = await idxRes.json();

  console.log(`R2 objects under catalog/: ${objects.length}`);
  console.log(`Manifest version=${manifest.version}, bucket=${manifest.bucket}, papers=${manifest.papers.length}`);

  let missingCount = 0;
  let smallCount = 0;
  let totalR2PdfBytes = 0;
  const perSubject = new Map();

  for (const s of manifest.subjects) {
    perSubject.set(s.code, {
      code: s.code,
      name: s.name,
      cached: 0,
      onDemand: 0,
      years: new Set(),
      variants: new Set(),
      paperTypes: { mcq: 0, structured: 0 },
      r2Bytes: 0,
    });
  }

  for (const p of manifest.papers) {
    const stat = perSubject.get(p.subjectCode);
    if (stat) {
      stat.years.add(p.year);
      stat.variants.add(p.variant);
      stat.paperTypes[p.paperType] = (stat.paperTypes[p.paperType] || 0) + 1;
      if (p.cachedInR2) {
        stat.cached++;
      } else {
        stat.onDemand++;
      }
    }

    if (p.cachedInR2) {
      const qpObj = objectMap.get(p.qpObjectKey);
      const msObj = objectMap.get(p.msObjectKey);
      if (!qpObj || !msObj) {
        missingCount++;
        console.error(`MISSING R2 object for ${p.id}: qp=${Boolean(qpObj)} ms=${Boolean(msObj)}`);
      } else {
        if (qpObj.size <= 10_000 || msObj.size <= 10_000) {
          smallCount++;
          console.error(`SMALL PDF in R2 for ${p.id}: qp=${qpObj.size}, ms=${msObj.size}`);
        }
        totalR2PdfBytes += qpObj.size + msObj.size;
        if (stat) stat.r2Bytes += qpObj.size + msObj.size;
      }
    }
  }

  console.log("\nPer-subject breakdown:");
  let totalCached = 0;
  let totalOnDemand = 0;
  for (const stat of perSubject.values()) {
    totalCached += stat.cached;
    totalOnDemand += stat.onDemand;
    const yrs = Array.from(stat.years).sort((a, b) => b - a).join(",");
    const vars = Array.from(stat.variants).sort().join(",");
    console.log(
      `  ${stat.code} ${stat.name.padEnd(20)} | cached=${String(stat.cached).padStart(2)} | onDemand=${String(stat.onDemand).padStart(2)} | total=${String(stat.cached + stat.onDemand).padStart(2)} | mcq=${stat.paperTypes.mcq} struct=${stat.paperTypes.structured} | R2=${(stat.r2Bytes / 1024 / 1024).toFixed(2)} MB | years=[${yrs}] | vars=[${vars}]`,
    );
  }

  console.log(
    `\nVERIFICATION SUMMARY: totalPapers=${manifest.papers.length}, cachedInR2=${totalCached}, onDemand=${totalOnDemand}, totalR2PdfBytes=${totalR2PdfBytes} (${(totalR2PdfBytes / 1024 / 1024).toFixed(2)} MB), missingInR2=${missingCount}, smallFiles=${smallCount}`,
  );

  if (missingCount > 0 || smallCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
