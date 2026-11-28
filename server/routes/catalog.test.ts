import { describe, it, expect, beforeEach } from "vitest";
import { app } from "../app.js";
import {
  clearCatalogMemoryCache,
  setCatalogManifestLoaderForTesting,
  type CatalogManifest,
} from "../services/r2CatalogService.js";

describe("A-Level R2 Catalog & Hybrid Lazy-Cache Routes", () => {
  const sampleManifest: CatalogManifest = {
    version: 1,
    generatedAt: "2026-11-27T15:00:00.000Z",
    bucket: "lockedin",
    subjects: [
      { code: "9706", name: "Accounting" },
      { code: "9702", name: "Physics" },
      { code: "9708", name: "Economics" },
    ],
    papers: [
      {
        id: "9706-2024-m_j-12",
        subjectCode: "9706",
        subjectName: "Accounting",
        paperCode: "9706/12/M/J/24",
        paperNumber: "1",
        paperType: "mcq",
        year: 2024,
        session: "m_j",
        sessionLabel: "May/June",
        variant: "12",
        qpObjectKey: "catalog/9706/2024/m_j/9706_s24_qp_12.pdf",
        msObjectKey: "catalog/9706/2024/m_j/9706_s24_ms_12.pdf",
        cachedInR2: true,
        qpSizeBytes: 1514018,
        msSizeBytes: 120000,
        totalMarks: 30,
        durationMinutes: 60,
      },
      {
        id: "9702-2023-o_n-22",
        subjectCode: "9702",
        subjectName: "Physics",
        paperCode: "9702/22/O/N/23",
        paperNumber: "2",
        paperType: "structured",
        year: 2023,
        session: "o_n",
        sessionLabel: "Oct/Nov",
        variant: "22",
        qpObjectKey: "catalog/9702/2023/o_n/9702_w23_qp_22.pdf",
        msObjectKey: "catalog/9702/2023/o_n/9702_w23_ms_22.pdf",
        cachedInR2: true,
        qpSizeBytes: 512000,
        msSizeBytes: 340000,
        totalMarks: 60,
        durationMinutes: 75,
      },
      {
        id: "9708-2021-m_j-22",
        subjectCode: "9708",
        subjectName: "Economics",
        paperCode: "9708/22/M/J/21",
        paperNumber: "2",
        paperType: "structured",
        year: 2021,
        session: "m_j",
        sessionLabel: "May/June",
        variant: "22",
        qpObjectKey: "catalog/9708/2021/m_j/9708_s21_qp_22.pdf",
        msObjectKey: "catalog/9708/2021/m_j/9708_s21_ms_22.pdf",
        cachedInR2: false,
        sourceQpUrl: "https://example.com/9708_s21_qp_22.pdf",
        sourceMsUrl: "https://example.com/9708_s21_ms_22.pdf",
        totalMarks: 40,
        durationMinutes: 90,
      },
    ],
  };

  beforeEach(() => {
    clearCatalogMemoryCache();
    setCatalogManifestLoaderForTesting(async () => sampleManifest);
  });

  it("lists catalog papers with subject, year, variant, and session facets", async () => {
    const res = await app.request("/api/catalog");
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      bucket: string;
      totalCount: number;
      cachedCount: number;
      onDemandCount: number;
      storageUsage: {
        cachedBytes: number;
        safetyCapBytes: number;
        freeTierLimitBytes: number;
        percentOfFreeTier: number;
      };
      facets: {
        subjects: Array<{ code: string; name: string; count: number }>;
        years: number[];
        variants: string[];
      };
      papers: Array<{ id: string }>;
    };

    expect(body.bucket).toBe("lockedin");
    expect(body.totalCount).toBe(3);
    expect(body.cachedCount).toBe(2);
    expect(body.onDemandCount).toBe(1);
    expect(body.storageUsage.cachedBytes).toBe(1514018 + 120000 + 512000 + 340000);
    expect(body.storageUsage.freeTierLimitBytes).toBe(10 * 1024 * 1024 * 1024);
    expect(body.facets.subjects.map((s) => s.code)).toContain("9706");
    expect(body.facets.years).toEqual([2024, 2023, 2021]);
    expect(body.facets.variants).toEqual(["12", "22"]);
  });

  it("filters catalog papers by subject, year, variant, and cacheState", async () => {
    const bySub = await app.request("/api/catalog?subject=9706");
    const subBody = (await bySub.json()) as { papers: Array<{ id: string }> };
    expect(subBody.papers.map((p) => p.id)).toEqual(["9706-2024-m_j-12"]);

    const byVar = await app.request("/api/catalog?variant=22&year=2023");
    const varBody = (await byVar.json()) as { papers: Array<{ id: string }> };
    expect(varBody.papers.map((p) => p.id)).toEqual(["9702-2023-o_n-22"]);

    const byOnDemand = await app.request("/api/catalog?cacheState=on_demand");
    const odBody = (await byOnDemand.json()) as { papers: Array<{ id: string }> };
    expect(odBody.papers.map((p) => p.id)).toEqual(["9708-2021-m_j-22"]);
  });

  it("imports a catalog paper into the authenticated user workspace on POST /api/catalog/:id/start", async () => {
    const res = await app.request("/api/catalog/9702-2023-o_n-22/start", {
      method: "POST",
      headers: {
        Authorization: "Bearer test-token-user-catalog-tester",
      },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      paper: { id: string; paper_code: string; qp_object_key: string };
      questions: Array<{ question_number: string }>;
    };

    expect(body.paper.paper_code).toBe("9702/22/O/N/23");
    expect(body.paper.qp_object_key).toBe("catalog/9702/2023/o_n/9702_w23_qp_22.pdf");
    expect(body.questions.length).toBeGreaterThan(0);
  });
});
