import { z } from "zod";
import { getGeminiClient } from "../lib/geminiClient.js";
import { getGeminiFallbackModels, getGeminiModelLite } from "../config/models.js";
import { mapQuestionsToQpPages } from "../../shared/qpPageMapper.js";
import { logGeminiUsage } from "./usageLogger.js";

export interface ParsedQuestionRow {
  question_number: string;
  page_numbers: number[];
  max_marks: number;
  topic_tag: string;
  ms_text: string;
  ms_mark_codes: string[];
  ms_keywords: string[];
  er_commentary?: string;
  mcq_correct_option?: string;
  order_index: number;
}

export const ParsedQuestionSchema = z.object({
  question_number: z.string().min(1),
  page_numbers: z.array(z.number()).default([]),
  max_marks: z.number().positive(),
  topic_tag: z.string().default("General"),
  ms_text: z.string().default(""),
  ms_mark_codes: z.array(z.string()).default([]),
  ms_keywords: z.array(z.string()).default([]),
  er_commentary: z.string().optional(),
  mcq_correct_option: z.string().optional(),
  order_index: z.number().default(0),
});

export const ChunkPaperResultSchema = z.object({
  questions: z.array(ParsedQuestionSchema),
  totalMarks: z.number(),
});

export type ChunkPaperResult = z.infer<typeof ChunkPaperResultSchema>;

function romanToInt(r: string): number {
  const map: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  return map[r.toLowerCase()] ?? 0;
}

function parseQParts(qStr: string): { main: number; part: string; sub: number } {
  const m = qStr.match(/^(\d+)(?:\(([a-z])\))?(?:\(([ivx]+)\))?$/i);
  if (!m) return { main: 0, part: "", sub: 0 };
  return {
    main: parseInt(m[1]!, 10),
    part: m[2]?.toLowerCase() || "",
    sub: m[3] ? romanToInt(m[3]) : 0,
  };
}

function isSequential(prev: string, next: string): boolean {
  if (!prev) return true;
  const p = parseQParts(prev);
  const n = parseQParts(next);

  if (n.main < p.main) return false;
  if (n.main > p.main + 1) return false;
  if (n.main === p.main + 1) return true;

  // Same main question:
  if (n.part < p.part) return false;
  if (n.part === p.part) {
    if (n.sub <= p.sub) return false;
  }
  return true;
}

/**
 * Regex-based Cambridge question splitter fallback for structured papers.
 * Identifies question headers like "1(a)", "1(b)(i)", "Question 2", etc.
 */
export function heuristicCambridgeStructuredChunker(
  qpTextPages: string[],
  msTextPages: string[],
  erTextPages: string[] = [],
): ParsedQuestionRow[] {
  const fullMs = msTextPages.join("\n\n");
  const fullEr = erTextPages.join("\n\n");

  // 1. Look for sub-questions like 1(a), 1(b)(i), 2(c)(ii)
  const subQRegex = /(?:^|\s|\n)([1-9]\d?\s*\([a-h]\)(?:\s*\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\))?)/gi;
  const rawSubMatches: Array<{ rawNum: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = subQRegex.exec(fullMs)) !== null) {
    const rawNum = m[1]!.replace(/\s+/g, "").toLowerCase();
    rawSubMatches.push({ rawNum, index: m.index });
  }

  // Filter with sequential progression to ignore references in guidance columns
  const cleanSubSeq: Array<{ rawNum: string; index: number }> = [];
  let lastQ = "";
  for (const c of rawSubMatches) {
    if (isSequential(lastQ, c.rawNum)) {
      cleanSubSeq.push(c);
      lastQ = c.rawNum;
    }
  }

  let questionsFound = cleanSubSeq;

  // 2. If sub-questions were not found, try matching main question headers: "Question 1", "1.", etc.
  if (questionsFound.length < 2) {
    const mainQRegex = /(?:^|\n|\s)(?:Question\s+)?([1-9]\d?)(?:\s*[:\-\.]|\s+(?=[A-Z\[\(]))/gi;
    const rawMainMatches: Array<{ rawNum: string; index: number }> = [];
    while ((m = mainQRegex.exec(fullMs)) !== null) {
      const rawNum = m[1]!.trim();
      rawMainMatches.push({ rawNum, index: m.index });
    }

    const cleanMainSeq: Array<{ rawNum: string; index: number }> = [];
    let lastMain = 0;
    for (const c of rawMainMatches) {
      const num = parseInt(c.rawNum, 10);
      if (num === lastMain + 1) {
        cleanMainSeq.push(c);
        lastMain = num;
      }
    }
    if (cleanMainSeq.length >= 2) {
      questionsFound = cleanMainSeq;
    }
  }

  // If regex found distinct questions, slice text blocks
  if (questionsFound.length >= 2) {
    const rows: ParsedQuestionRow[] = [];
    for (let i = 0; i < questionsFound.length; i++) {
      const current = questionsFound[i]!;
      const next = questionsFound[i + 1];
      const chunkText = next
        ? fullMs.slice(current.index, next.index).trim()
        : fullMs.slice(current.index).trim();

      // Extract mark codes (M1, A1, B1, C1, FT, etc.)
      const allMarkCodes = chunkText.match(/\b([MABC]\d{1,2}|FT|ecf|cao|oe|awrt|soi)\b/g) ?? [];
      const uniqueMarkCodes = Array.from(new Set(allMarkCodes));

      // Extract mark count: look for [1], [2], [3] or sum of M/A/B/C codes
      let maxMarks = 1;
      const bracketMatch = chunkText.match(/\[(\d{1,2})\]/);
      if (bracketMatch?.[1]) {
        maxMarks = parseInt(bracketMatch[1], 10);
      } else {
        const primaryCodes = allMarkCodes.filter((c) => /^[MABC]\d/.test(c));
        if (primaryCodes.length > 0) {
          maxMarks = primaryCodes.length;
        }
      }

      // Check matching ER commentary
      let erCommentary: string | undefined = undefined;
      if (fullEr) {
        const erIdx = fullEr.indexOf(current.rawNum);
        if (erIdx !== -1) {
          erCommentary = fullEr.slice(erIdx, erIdx + 400).trim();
        }
      }

      rows.push({
        question_number: current.rawNum,
        page_numbers: [1],
        max_marks: Math.max(1, Math.min(25, maxMarks)),
        topic_tag: `Question ${current.rawNum.toUpperCase()}`,
        ms_text: chunkText.slice(0, 800),
        ms_mark_codes: uniqueMarkCodes,
        ms_keywords: [],
        er_commentary: erCommentary,
        order_index: i,
      });
    }

    return mapQuestionsToQpPages(qpTextPages, rows);
  }

  // Fallback default: create questions 1 to 7 based on pages
  const defaultCount = Math.min(8, Math.max(4, qpTextPages.length - 2));
  const fallbackRows: ParsedQuestionRow[] = [];
  for (let i = 1; i <= defaultCount; i++) {
    fallbackRows.push({
      question_number: String(i),
      page_numbers: [i + 1],
      max_marks: 8,
      topic_tag: `Question ${i}`,
      ms_text: msTextPages[i] || `Mark scheme criteria for Question ${i}`,
      ms_mark_codes: ["M1", "A1", "B1"],
      ms_keywords: [],
      order_index: i - 1,
    });
  }
  return fallbackRows;
}

/**
 * Primary auto-chunker for Cambridge past papers.
 * Sends extracted QP + MS text to GEMINI_MODEL_LITE with strict JSON Schema.
 * Falls back to high-precision heuristic splitter if AI is unconfigured or rate limited.
 */
export async function chunkStructuredPaper(
  qpTextPages: string[],
  msTextPages: string[],
  erTextPages: string[] = [],
  userId?: string,
): Promise<ParsedQuestionRow[]> {
  const gemini = getGeminiClient();

  if (gemini) {
    const qpSample = qpTextPages
      .map((t, idx) => `=== PAGE ${idx + 1} ===\n${t}`)
      .join("\n\n")
      .slice(0, 30000);
    const msSample = msTextPages
      .map((t, idx) => `=== MS PAGE ${idx + 1} ===\n${t}`)
      .join("\n\n")
      .slice(0, 28000);
    const erSample = erTextPages.slice(0, 5).join("\n").slice(0, 4000);

    const prompt = `You are a Principal Cambridge International Examiner and Senior Exam Parser.
Analyze the following Question Paper (QP) and Mark Scheme (MS) text for a Cambridge A-Level Structured Paper.
Split the paper into its constituent ordered questions and sub-questions (e.g. "1(a)", "1(b)(i)", "2(a)", etc.).

For each question:
- "question_number": e.g. "1(a)", "1(b)", "2"
- "page_numbers": array of exact 1-based QP integer page numbers ("=== PAGE X ===") where this question appears (never include cover/blank pages)
- "max_marks": integer total marks awarded for this question (e.g. 2, 3, 5)
- "topic_tag": brief topic name (e.g. "Kinematics", "Waves", "Nuclear Physics")
- "ms_text": the exact mark scheme criteria/guidance for this question
- "ms_mark_codes": array of Cambridge mark codes (e.g. ["M1", "A1", "B1"])
- "ms_keywords": array of mandatory bolded/underlined phrases from the mark scheme
- "er_commentary": commentary from examiner report if relevant, or omit

QP Content:
${qpSample}

MS Content:
${msSample}
${erSample ? `\nER Content:\n${erSample}` : ""}`;

    for (const model of getGeminiFallbackModels(getGeminiModelLite())) {
      try {
        const response = await gemini.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        if (userId) {
          await logGeminiUsage({
            userId,
            endpoint: "POST /api/papers/ingest",
            modelUsed: model,
            usageMetadata: response.usageMetadata,
          });
        }

        const responseText = response.text || "[]";
        const parsed = JSON.parse(responseText);
        const validated = z.array(ParsedQuestionSchema).parse(parsed);

        const ordered = validated.map((q, idx) => ({
          ...q,
          order_index: idx,
        }));

        // Verify/repair page_numbers against actual QP pages so questions never collapse onto Page 1
        const allOnPage1 =
          qpTextPages.length > 2 &&
          ordered.length > 2 &&
          ordered.every((q) => q.page_numbers.length === 0 || (q.page_numbers.length === 1 && q.page_numbers[0] === 1));

        return allOnPage1 ? mapQuestionsToQpPages(qpTextPages, ordered) : ordered;
      } catch (err) {
        console.warn(`Gemini structured chunker failed on ${model}:`, err);
      }
    }
  }

  // Heuristic rule-based fallback
  return heuristicCambridgeStructuredChunker(qpTextPages, msTextPages, erTextPages);
}
