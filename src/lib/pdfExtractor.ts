/**
 * Client-Side PDF Processing & Text Extraction (pdfjs-dist)
 * Dynamically imported to keep initial bundle load fast.
 * Extracts text layer in the browser to keep serverless CPU/RAM tiny.
 */

export interface PageTextResult {
  pageNumber: number;
  text: string;
}

export interface ExtractedPdfPayload {
  numPages: number;
  pagesText: string[];
  isScannedPdf: boolean;
  pageImages?: string[];
}

export async function extractPdfTextPages(
  fileOrBuffer: File | Blob | ArrayBuffer | Uint8Array,
  onProgress?: (progressPercent: number) => void,
): Promise<ExtractedPdfPayload> {
  const pdfjsLib = await import("pdfjs-dist");

  // In browser environments with Web Workers, configure worker
  if (typeof window !== "undefined" && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    try {
      const workerUrl = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    } catch {
      // Worker fallback
    }
  }

  let data: ArrayBuffer | Uint8Array;
  if (fileOrBuffer instanceof Blob) {
    data = await fileOrBuffer.arrayBuffer();
  } else {
    data = fileOrBuffer;
  }

  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });

  const doc = await loadingTask.promise;
  const numPages = doc.numPages;
  const pagesText: string[] = [];

  let totalCharsExtracted = 0;

  for (let i = 1; i <= numPages; i++) {
    const page = await doc.getPage(i);
    const textContent = await page.getTextContent();
    const pageStrings = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .filter(Boolean);

    const fullPageText = pageStrings.join(" ").trim();
    totalCharsExtracted += fullPageText.length;
    pagesText.push(fullPageText);

    if (onProgress) {
      onProgress(Math.round((i / numPages) * 100));
    }
  }

  // Scanned PDF detection: if average text per page is less than 30 characters
  const isScannedPdf = totalCharsExtracted / Math.max(1, numPages) < 30;

  return {
    numPages,
    pagesText,
    isScannedPdf,
  };
}

/**
 * Renders high-DPI page thumbnail on demand for question viewer or preview
 */
export async function renderPdfPageThumbnail(
  fileOrBuffer: File | Blob | ArrayBuffer | Uint8Array,
  pageNumber = 1,
  maxDimension = 800,
): Promise<string | null> {
  if (typeof window === "undefined" || !document.createElement) {
    return null;
  }

  const pdfjsLib = await import("pdfjs-dist");

  let data: ArrayBuffer | Uint8Array;
  if (fileOrBuffer instanceof Blob) {
    data = await fileOrBuffer.arrayBuffer();
  } else {
    data = fileOrBuffer;
  }

  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;
  const page = await doc.getPage(pageNumber);

  const initialViewport = page.getViewport({ scale: 1.0 });
  const scale = Math.min(
    maxDimension / initialViewport.width,
    maxDimension / initialViewport.height,
  );
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  await page.render({
    canvasContext: ctx,
    canvas,
    viewport,
  }).promise;

  return canvas.toDataURL("image/webp", 0.85);
}
