import { apiClient, getApiBaseUrl } from "./apiClient.ts";

export interface PresignUploadParams {
  fileType: "qp" | "ms" | "er" | "answer";
  paperId?: string;
  attemptId?: string;
  questionId?: string;
}

export interface PresignUploadResponse {
  uploadUrl: string;
  objectKey: string;
}

export interface UploadFileOptions {
  onProgress?: (progressPercent: number) => void;
}

/**
 * Uploads a file directly to Cloudflare R2 via short-lived presigned PUT URL.
 * NEVER proxies binary files through Vercel /api routes (avoids 4.5 MB body limit).
 */
export async function uploadFileToR2(
  file: File | Blob,
  params: PresignUploadParams,
  options: UploadFileOptions = {},
): Promise<{ objectKey: string }> {
  const mimeType = file.type || "application/octet-stream";
  const fileSize = file.size;

  // 1. Request presigned PUT URL from Hono backend
  const { uploadUrl, objectKey } = await apiClient.post<PresignUploadResponse>(
    "/api/storage/presign-upload",
    {
      mimeType,
      fileSize,
      fileType: params.fileType,
      paperId: params.paperId,
      attemptId: params.attemptId,
      questionId: params.questionId,
    },
  );

  // 2. Upload directly to Cloudflare R2 (or local dev proxy) with progress tracking
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const targetUrl = uploadUrl.startsWith("/") ? `${getApiBaseUrl()}${uploadUrl}` : uploadUrl;
    xhr.open("PUT", targetUrl, true);
    xhr.setRequestHeader("Content-Type", mimeType);

    if (xhr.upload && options.onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          options.onProgress?.(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        options.onProgress?.(100);
        resolve();
      } else {
        reject(
          new Error(
            `Direct R2 upload failed with status ${xhr.status}: ${xhr.statusText || "Upload rejected"}`,
          ),
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          `Direct R2 upload failed due to network or CORS error. If connecting to a live Cloudflare R2 bucket, verify CORS is configured on your R2 bucket settings for http://localhost:5173.`,
        ),
      );
    };

    xhr.send(file);
  });

  return { objectKey };
}
