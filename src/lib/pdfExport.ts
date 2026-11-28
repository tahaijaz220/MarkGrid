export interface GradedPdfPageImage {
  jpegBytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function canvasToJpegPage(canvas: HTMLCanvasElement, quality = 0.9): GradedPdfPageImage {
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = dataUrl.split(",")[1] ?? "";
  return {
    jpegBytes: base64ToUint8Array(base64),
    pixelWidth: canvas.width,
    pixelHeight: canvas.height,
  };
}

/**
 * Generates a valid multi-page PDF 1.4 binary Blob containing JPEG-encoded graded pages.
 * Zero external runtime dependencies.
 */
export function buildPdfFromJpegPages(pages: GradedPdfPageImage[]): Blob {
  if (pages.length === 0) {
    return new Blob([], { type: "application/pdf" });
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.byteLength;
  };
  const pushStr = (str: string) => {
    pushBytes(encoder.encode(str));
  };

  const objectOffsets = new Map<number, number>();
  const beginObj = (id: number) => {
    objectOffsets.set(id, offset);
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => {
    pushStr("endobj\n");
  };

  // PDF Header
  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  const pageCount = pages.length;
  // Obj 1: Catalog, Obj 2: Pages
  // Each page i uses 3 objects: Page (3 + 3*i), Content (4 + 3*i), Image XObject (5 + 3*i)
  const pageIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageIds.push(3 + i * 3);
  }

  beginObj(1);
  pushStr("<< /Type /Catalog /Pages 2 0 R >>\n");
  endObj();

  beginObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>\n`);
  endObj();

  for (let i = 0; i < pageCount; i++) {
    const page = pages[i]!;
    const pageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const imageObjId = 5 + i * 3;

    // Standard PDF point dimensions scaled cleanly (max width ~595pt A4)
    const ptWidth = 595;
    const ptHeight = Math.round((page.pixelHeight / Math.max(1, page.pixelWidth)) * ptWidth);

    beginObj(pageObjId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptWidth} ${ptHeight}] /Resources << /XObject << /Im${i} ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\n`,
    );
    endObj();

    const contentStream = `q\n${ptWidth} 0 0 ${ptHeight} 0 0 cm\n/Im${i} Do\nQ\n`;
    beginObj(contentObjId);
    pushStr(`<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\n`);
    endObj();

    beginObj(imageObjId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.byteLength} >>\nstream\n`,
    );
    pushBytes(page.jpegBytes);
    pushStr("\nendstream\n");
    endObj();
  }

  // XRef Table
  const maxObjId = 2 + pageCount * 3;
  const xrefStart = offset;
  pushStr(`xref\n0 ${maxObjId + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let id = 1; id <= maxObjId; id++) {
    const off = objectOffsets.get(id) ?? 0;
    pushStr(`${String(off).padStart(10, "0")} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${maxObjId + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const blobParts: BlobPart[] = chunks.map((u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer);
  return new Blob(blobParts, { type: "application/pdf" });
}
