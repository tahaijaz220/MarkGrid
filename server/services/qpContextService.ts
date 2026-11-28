import { fetchUserObjectBytes } from "./r2MediaService.js";
import type { PaperRecord, QuestionRecord } from "../routes/papers.js";

export interface QuestionPaperContext {
  qpStemText: string;
  contextPages: number[];
  pdfBase64?: string;
}

export interface PaperQpContextLoader {
  getContextForQuestion: (question: QuestionRecord) => QuestionPaperContext | null;
}

const MAX_INLINE_QP_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

function getMainQuestionNumber(questionNumber: string): number | null {
  const m = questionNumber.trim().match(/^(\d+)/);
  return m?.[1] ? parseInt(m[1], 10) : null;
}

function hasVisualFigureOrGraphCue(text: string): boolean {
  return /\b(fig(?:ure)?\.?\s*\d|graph|sketch|plot|curve|diagram|axes|gradient|displacement|velocity|variation)\b/i.test(
    text,
  );
}

function looksLikePdf(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 10) return false;
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
}

async function extractPdfPageTexts(bytes: Uint8Array): Promise<string[]> {
  if (!looksLikePdf(bytes)) return [];
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const joined = tc.items
        .map((it) => ("str" in it ? it.str : ""))
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      pages.push(joined);
    }
    return pages;
  } catch {
    return [];
  }
}

/**
 * Loads the Question Paper PDF ONCE per paper grading run and resolves the complete
 * multi-page stem text + reference PDF context (so e.g. Question 1(b)(v) on Page 6
 * receives Figure 1.1 & full context from Pages 4-6).
 */
export async function loadPaperQpContext(params: {
  userId: string;
  paper?: PaperRecord;
  questions?: QuestionRecord[];
}): Promise<PaperQpContextLoader> {
  const { userId, paper, questions = [] } = params;
  if (!paper?.qp_object_key) {
    return { getContextForQuestion: () => null };
  }

  const fetched = await fetchUserObjectBytes(userId, paper.qp_object_key).catch(() => null);
  if (!fetched || fetched.bytes.byteLength === 0) {
    return { getContextForQuestion: () => null };
  }

  const qpBytes = fetched.bytes;
  const pageTexts = await extractPdfPageTexts(qpBytes);
  const canAttachPdf = looksLikePdf(qpBytes) && qpBytes.byteLength <= MAX_INLINE_QP_PDF_BYTES;
  const cachedPdfBase64 = canAttachPdf ? Buffer.from(qpBytes).toString("base64") : undefined;

  return {
    getContextForQuestion(question: QuestionRecord): QuestionPaperContext | null {
      const mainNum = getMainQuestionNumber(question.question_number);
      const qPages = question.page_numbers.filter((p) => p >= 1);
      const qMinPage = qPages.length > 0 ? Math.min(...qPages) : 1;
      const qMaxPage = qPages.length > 0 ? Math.max(...qPages) : qMinPage;

      // Include all sibling pages belonging to the same main question up to qMaxPage
      // so later subparts (e.g. 1(b)(v) on Page 6) inherit Page 4's Figure 1.1 & stem!
      let stemMinPage = qMinPage;
      for (const sibling of questions) {
        if (mainNum !== null && getMainQuestionNumber(sibling.question_number) === mainNum) {
          for (const p of sibling.page_numbers) {
            if (p >= 1 && p < stemMinPage) {
              stemMinPage = p;
            }
          }
        }
      }

      const needsVisualContext =
        qMaxPage > stemMinPage ||
        hasVisualFigureOrGraphCue(question.ms_text) ||
        hasVisualFigureOrGraphCue(question.topic_tag) ||
        (pageTexts[qMinPage - 1] ? hasVisualFigureOrGraphCue(pageTexts[qMinPage - 1]!) : false);

      // If no sibling pages were recorded earlier but question still references an earlier Figure/graph,
      // step back 1-2 pages defensively so previous-page figures are captured.
      if (stemMinPage === qMinPage && qMinPage > 1 && needsVisualContext) {
        stemMinPage = Math.max(1, qMinPage - 2);
      }

      const contextPages: number[] = [];
      for (let p = stemMinPage; p <= qMaxPage; p++) {
        contextPages.push(p);
      }

      const qpStemText = contextPages
        .map((p) => {
          const text = pageTexts[p - 1] ?? "";
          return text ? `--- QP Page ${p} ---\n${text}` : "";
        })
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 6500);

      const attachPdf =
        Boolean(cachedPdfBase64) &&
        (needsVisualContext || contextPages.length > 1);

      if (!qpStemText && !attachPdf) {
        return null;
      }

      return {
        qpStemText,
        contextPages,
        pdfBase64: attachPdf ? cachedPdfBase64 : undefined,
      };
    },
  };
}
