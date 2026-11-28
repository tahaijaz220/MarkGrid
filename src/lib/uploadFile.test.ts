import { describe, it, expect, vi, beforeEach } from "vitest";
import { uploadFileToR2 } from "./uploadFile.ts";
import { apiClient } from "./apiClient.ts";

describe("uploadFileToR2 helper", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("obtains presigned PUT URL and uploads file directly to R2", async () => {
    const mockPost = vi.spyOn(apiClient, "post").mockResolvedValue({
      uploadUrl: "https://r2.cloudflarestorage.com/mock-upload-url?token=abc",
      objectKey: "test-user/papers/p1/qp.pdf",
    });

    // Mock XMLHttpRequest
    const xhrMock = {
      open: vi.fn(),
      setRequestHeader: vi.fn(),
      send: vi.fn((_file?: unknown) => {}),
      upload: {},
      status: 200,
      statusText: "OK",
    };

    // Mock XMLHttpRequest constructor
    class MockXMLHttpRequest {
      open = xhrMock.open;
      setRequestHeader = xhrMock.setRequestHeader;
      upload = xhrMock.upload;
      status = 200;
      statusText = "OK";
      onload: (() => void) | null = null;
      send = vi.fn((file: unknown) => {
        xhrMock.send(file);
        this.status = 200;
        this.onload?.();
      });
    }

    const originalXHR = window.XMLHttpRequest;
    window.XMLHttpRequest = MockXMLHttpRequest as unknown as typeof XMLHttpRequest;

    const dummyFile = new File(["test pdf content"], "qp.pdf", { type: "application/pdf" });
    const progressSpy = vi.fn();

    const result = await uploadFileToR2(
      dummyFile,
      { fileType: "qp", paperId: "p1" },
      { onProgress: progressSpy },
    );

    expect(mockPost).toHaveBeenCalledWith(
      "/api/storage/presign-upload",
      expect.objectContaining({
        mimeType: "application/pdf",
        fileType: "qp",
        paperId: "p1",
      }),
    );

    expect(xhrMock.open).toHaveBeenCalledWith(
      "PUT",
      "https://r2.cloudflarestorage.com/mock-upload-url?token=abc",
      true,
    );
    expect(xhrMock.setRequestHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
    expect(xhrMock.send).toHaveBeenCalledWith(dummyFile);
    expect(result.objectKey).toBe("test-user/papers/p1/qp.pdf");

    window.XMLHttpRequest = originalXHR;
  });
});
