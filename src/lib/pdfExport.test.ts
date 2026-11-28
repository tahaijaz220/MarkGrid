import { describe, it, expect } from "vitest";
import { buildPdfFromJpegPages } from "./pdfExport.ts";

describe("pdfExport (Multi-page Red-Pen Graded PDF Builder)", () => {
  it("builds a valid PDF 1.4 binary Blob from JPEG page buffers", async () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const blob = buildPdfFromJpegPages([
      { jpegBytes: fakeJpeg, pixelWidth: 800, pixelHeight: 1120 },
      { jpegBytes: fakeJpeg, pixelWidth: 800, pixelHeight: 1120 },
    ]);

    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(200);

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Count 2");
    expect(text).toContain("/Filter /DCTDecode");
    expect(text.trim().endsWith("%%EOF")).toBe(true);
  });
});
