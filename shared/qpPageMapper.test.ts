import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { mapQuestionsToQpPages } from "./qpPageMapper.js";
import { heuristicCambridgeStructuredChunker } from "../server/services/paperChunker.js";

describe("Cambridge Question-to-PDF-Page Mapper", () => {
  it("skips cover/data/blank pages and maps real 9702/22/M/J/26 sub-questions onto pages 4-19", async () => {
    const qpPath = path.resolve(process.cwd(), "paper/9702_s26_qp_22.pdf");
    const msPath = path.resolve(process.cwd(), "paper/9702_s26_ms_22.pdf");

    const qpDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(fs.readFileSync(qpPath)),
    }).promise;
    const qpPages: string[] = [];
    for (let p = 1; p <= qpDoc.numPages; p++) {
      const pg = await qpDoc.getPage(p);
      const tc = await pg.getTextContent();
      qpPages.push(
        tc.items
          .map((it) => ("str" in it ? it.str : ""))
          .filter(Boolean)
          .join(" "),
      );
    }

    const msDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(fs.readFileSync(msPath)),
    }).promise;
    const msPages: string[] = [];
    for (let p = 1; p <= msDoc.numPages; p++) {
      const pg = await msDoc.getPage(p);
      const tc = await pg.getTextContent();
      msPages.push(
        tc.items
          .map((it) => ("str" in it ? it.str : ""))
          .filter(Boolean)
          .join(" "),
      );
    }

    const chunked = heuristicCambridgeStructuredChunker(qpPages, msPages, []);
    const mapped = mapQuestionsToQpPages(qpPages, chunked);

    expect(mapped.length).toBe(32);
    // Cover sheet (1), Data (2), Blank (3), Blank (7), Copyright (20) must NOT receive questions
    for (const q of mapped) {
      expect(q.page_numbers[0]).toBeGreaterThanOrEqual(4);
      expect(q.page_numbers[0]).toBeLessThanOrEqual(19);
      expect(q.page_numbers[0]).not.toBe(7);
    }

    const byNum = new Map(mapped.map((q) => [q.question_number, q.page_numbers[0]]));
    expect(byNum.get("1(a)")).toBe(4);
    expect(byNum.get("2(a)")).toBe(8);
    expect(byNum.get("4(a)")).toBe(12);
    expect(byNum.get("5(a)")).toBe(14);
    expect(byNum.get("5(c)(i)")).toBe(16);
    expect(byNum.get("6(a)")).toBe(18);
  }, 15000);
});
