import { useState } from "react";
import { Camera, Upload, Trash2, RotateCw, Loader2, CheckCircle2, FileImage } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { mediaAdapter } from "@/lib/mediaAdapter.ts";
import { uploadFileToR2 } from "@/lib/uploadFile.ts";

interface PhotoItem {
  id: string;
  previewUrl: string;
  objectKey?: string;
  rotation: number;
  isUploading: boolean;
  error?: string;
}

interface PhotoAnswerUploaderProps {
  attemptId: string;
  questionId: string;
  initialObjectKeys?: string[];
  onSaved: (objectKeys: string[]) => void;
}

async function compressAndRotateImage(file: File, rotationDeg: number = 0): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("No 2D canvas context"));

      let width = img.width;
      let height = img.height;
      const MAX_DIM = 1600;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width > height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }

      if (Math.abs(rotationDeg) % 180 === 90) {
        canvas.width = height;
        canvas.height = width;
      } else {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.drawImage(img, -width / 2, -height / 2, width, height);
      ctx.restore();

      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("WebP compression failed"));
        },
        "image/webp",
        0.85,
      );
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function PhotoAnswerUploader({
  attemptId,
  questionId,
  initialObjectKeys = [],
  onSaved,
}: PhotoAnswerUploaderProps) {
  const [photos, setPhotos] = useState<PhotoItem[]>(() =>
    initialObjectKeys.map((key) => ({
      id: key,
      previewUrl: "",
      objectKey: key,
      rotation: 0,
      isUploading: false,
    })),
  );

  const processAndUpload = async (file: File) => {
    const tempId = crypto.randomUUID();
    const localUrl = URL.createObjectURL(file);

    const newItem: PhotoItem = {
      id: tempId,
      previewUrl: localUrl,
      rotation: 0,
      isUploading: true,
    };

    setPhotos((prev) => [...prev, newItem]);

    try {
      // Compress and convert to WebP (max width 1600px)
      const compressedBlob = await compressAndRotateImage(file, 0);

      // Upload directly to R2
      const { objectKey } = await uploadFileToR2(compressedBlob, {
        fileType: "answer",
        attemptId,
        questionId,
      });

      setPhotos((prev) => {
        const next = prev.map((p) =>
          p.id === tempId ? { ...p, objectKey, isUploading: false } : p,
        );
        const savedKeys = next.map((p) => p.objectKey).filter((k): k is string => Boolean(k));
        onSaved(savedKeys);
        return next;
      });
    } catch (err: unknown) {
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === tempId
            ? { ...p, isUploading: false, error: err instanceof Error ? err.message : "Upload failed" }
            : p,
        ),
      );
    }
  };

  const handleCapturePhoto = async () => {
    try {
      const file = await mediaAdapter.capturePhoto();
      if (file) {
        await processAndUpload(file);
      }
    } catch (err) {
      console.error("Camera capture failed:", err);
    }
  };

  const handlePickDocument = async () => {
    try {
      const file = await mediaAdapter.pickDocument("image/*");
      if (file) {
        await processAndUpload(file);
      }
    } catch (err) {
      console.error("File selection failed:", err);
    }
  };

  const handleRotate = async (id: string) => {
    const item = photos.find((p) => p.id === id);
    if (!item) return;

    const newRotation = (item.rotation + 90) % 360;
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, rotation: newRotation } : p)));
  };

  const handleDelete = (id: string) => {
    setPhotos((prev) => {
      const next = prev.filter((p) => p.id !== id);
      const savedKeys = next.map((p) => p.objectKey).filter((k): k is string => Boolean(k));
      onSaved(savedKeys);
      return next;
    });
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] p-4 space-y-4 overflow-y-auto">
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div>
          <h4 className="text-xs font-semibold text-[var(--ink-primary)]">
            Physical Paper Photo Upload
          </h4>
          <p className="text-[11px] text-[var(--ink-secondary)]">
            Capture or upload handwritten work. Images are auto-compressed to WebP (max 1600px).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleCapturePhoto}
            className="h-8 gap-1.5 text-xs min-h-[44px] sm:min-h-0"
          >
            <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
            Camera
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePickDocument}
            className="h-8 gap-1.5 text-xs min-h-[44px] sm:min-h-0"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
            Upload File
          </Button>
        </div>
      </div>

      {/* Uploaded Photos Grid */}
      {photos.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center my-auto">
          <FileImage className="h-8 w-8 text-[var(--ink-muted)] mb-2" strokeWidth={1.5} />
          <p className="text-xs font-medium text-[var(--ink-primary)]">No photos uploaded for this question</p>
          <p className="text-[11px] text-[var(--ink-secondary)] mt-1 max-w-xs">
            Snap photos of your handwritten working on paper. You can add multiple pages.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {photos.map((item, idx) => (
            <div
              key={item.id}
              className="relative rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden flex flex-col"
            >
              <div className="relative aspect-[3/4] bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden">
                {item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={`Working Page ${idx + 1}`}
                    style={{ transform: `rotate(${item.rotation}deg)` }}
                    className="h-full w-full object-contain transition-transform duration-200"
                  />
                ) : (
                  <div className="text-center p-4">
                    <FileImage className="h-6 w-6 text-[var(--ink-muted)] mx-auto mb-1" strokeWidth={1.5} />
                    <span className="text-[10px] font-mono text-[var(--ink-muted)] truncate block">
                      Page {idx + 1}
                    </span>
                  </div>
                )}

                {item.isUploading && (
                  <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center text-white text-xs gap-1">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Uploading...</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between p-2 border-t border-[var(--border-hairline)] text-xs">
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[11px] font-medium text-[var(--ink-secondary)]">
                    Page {idx + 1}
                  </span>
                  {item.objectKey && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} />
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => handleRotate(item.id)}
                    title="Rotate 90°"
                  >
                    <RotateCw className="h-3 w-3" strokeWidth={1.5} />
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-[var(--ink-muted)] hover:text-red-600"
                    onClick={() => handleDelete(item.id)}
                    title="Delete photo"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                  </Button>
                </div>
              </div>

              {item.error && (
                <div className="p-1.5 bg-red-500/10 text-red-600 text-[10px] border-t border-red-500/20">
                  {item.error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
