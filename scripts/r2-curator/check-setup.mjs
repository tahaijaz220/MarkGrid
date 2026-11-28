import fs from "node:fs";
import path from "node:path";
import { getR2Gateway, r2ListAll } from "./env.mjs";

const STAGING_DIR =
  "C:\\Users\\mekae\\.gemini\\antigravity\\brain\\514e2909-1fcd-425e-8f78-89029d1d3684\\scratch\\r2-staging";

fs.mkdirSync(path.join(STAGING_DIR, "pdfs"), { recursive: true });

const gw = getR2Gateway();
console.log("R2 Gateway URL configured:", gw.url);

const existing = await r2ListAll(gw, "catalog/");
console.log(`Existing objects under catalog/: ${existing.length}`);
for (const obj of existing.slice(0, 20)) {
  console.log(` - ${obj.key} (${obj.size} bytes)`);
}

// Verify local 9702_s26 PDFs
for (const name of ["9702_s26_qp_22.pdf", "9702_s26_ms_22.pdf"]) {
  const p = path.resolve(process.cwd(), "paper", name);
  const buf = fs.readFileSync(p);
  const magic = buf.subarray(0, 5).toString("ascii");
  console.log(`Local ${name}: ${buf.byteLength} bytes, magic=${JSON.stringify(magic)}`);
}
