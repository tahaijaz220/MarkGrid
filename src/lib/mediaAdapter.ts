import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export interface MediaAdapter {
  capturePhoto(): Promise<File | null>;
  pickDocument(accept?: string): Promise<File | null>;
}

function base64ToFile(base64: string, format: string): File {
  const cleanFormat = (format || "jpeg").toLowerCase();
  const mime =
    cleanFormat === "png"
      ? "image/png"
      : cleanFormat === "webp"
        ? "image/webp"
        : "image/jpeg";
  const ext = cleanFormat === "png" ? "png" : cleanFormat === "webp" ? "webp" : "jpg";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mime });
  return new File([blob], `answer-camera-${Date.now()}.${ext}`, { type: mime });
}

export class WebMediaAdapter implements MediaAdapter {
  async capturePhoto(): Promise<File | null> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.setAttribute("capture", "environment");
      input.style.display = "none";

      input.onchange = () => {
        const file = input.files?.[0] ?? null;
        input.remove();
        resolve(file);
      };

      input.oncancel = () => {
        input.remove();
        resolve(null);
      };

      document.body.appendChild(input);
      input.click();
    });
  }

  async pickDocument(accept = "application/pdf,image/*"): Promise<File | null> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept;
      input.style.display = "none";

      input.onchange = () => {
        const file = input.files?.[0] ?? null;
        input.remove();
        resolve(file);
      };

      input.oncancel = () => {
        input.remove();
        resolve(null);
      };

      document.body.appendChild(input);
      input.click();
    });
  }
}

export class CapacitorCameraMediaAdapter extends WebMediaAdapter {
  override async capturePhoto(): Promise<File | null> {
    try {
      const photo = await Camera.getPhoto({
        quality: 90,
        allowEditing: false,
        resultType: CameraResultType.Base64,
        source: CameraSource.Camera,
        correctOrientation: true,
      });

      if (!photo.base64String) {
        return null;
      }

      return base64ToFile(photo.base64String, photo.format || "jpeg");
    } catch {
      // User cancelled camera or permission declined
      return null;
    }
  }
}

export function createPlatformMediaAdapter(): MediaAdapter {
  return Capacitor.isNativePlatform()
    ? new CapacitorCameraMediaAdapter()
    : new WebMediaAdapter();
}

let activeMediaAdapter: MediaAdapter = createPlatformMediaAdapter();

export function setMediaAdapter(adapter: MediaAdapter): void {
  activeMediaAdapter = adapter;
}

export function getMediaAdapter(): MediaAdapter {
  return activeMediaAdapter;
}

export const mediaAdapter: MediaAdapter = {
  capturePhoto: () => getMediaAdapter().capturePhoto(),
  pickDocument: (accept) => getMediaAdapter().pickDocument(accept),
};
