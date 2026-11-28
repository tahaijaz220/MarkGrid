import { z } from "zod";
import { getGeminiClient } from "../lib/geminiClient.js";
import { getGeminiModelLite } from "../config/models.js";
import { logGeminiUsage } from "./usageLogger.js";

export interface ParsedMcqQuestion {
  question_number: string;
  mcq_correct_option: string;
  max_marks: number;
}

export const McqQuestionSchema = z.object({
  question_number: z.string(),
  mcq_correct_option: z.enum(["A", "B", "C", "D"]),
  max_marks: z.number().default(1),
});

/**
 * Parses Paper 1 (MCQ) Mark Scheme text.
 * Runs deterministic regex first ($0 cost); falls back to GEMINI_MODEL_LITE if formatting is irregular.
 */
export async function parseMcqMarkScheme(
  msText: string,
  userId?: string,
): Promise<ParsedMcqQuestion[]> {
  // 1. Deterministic regex approach
  const regexPatterns = [
    // Pattern A: "1 A", "2 B", "3 C" or "1\tA"
    /\b(\d{1,2})\s*[\t:.\-|]?\s*([A-D])\b/g,
    // Pattern B: "Question 1 ... A"
    /(?:Question|Q)\s*(\d{1,2})[\s\S]*?\b([A-D])\b/gi,
  ];

  const foundMap = new Map<number, string>();

  for (const pattern of regexPatterns) {
    let match: RegExpExecArray | null;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(msText)) !== null) {
      const qNum = parseInt(match[1] || "", 10);
      const option = (match[2] || "").toUpperCase();
      if (qNum >= 1 && qNum <= 40 && ["A", "B", "C", "D"].includes(option)) {
        if (!foundMap.has(qNum)) {
          foundMap.set(qNum, option);
        }
      }
    }
    if (foundMap.size >= 30) {
      break;
    }
  }

  // If deterministic regex found at least 30 questions, format and return
  if (foundMap.size >= 30) {
    const sorted = Array.from(foundMap.entries()).sort((a, b) => a[0] - b[0]);
    return sorted.map(([num, opt]) => ({
      question_number: String(num),
      mcq_correct_option: opt,
      max_marks: 1,
    }));
  }

  // 2. Fallback to GEMINI_MODEL_LITE if irregular formatting
  const gemini = getGeminiClient();
  if (gemini) {
    try {
      const prompt = `You are a Cambridge International Assessment parser.
Extract the Question Number (1 to 40) and the correct answer option (A, B, C, or D) from this Paper 1 (Multiple Choice) Mark Scheme.
Return a JSON array of objects with keys: "question_number", "mcq_correct_option", "max_marks" (always 1).

Mark Scheme text:
${msText.slice(0, 15000)}`;

      const modelUsed = getGeminiModelLite();
      const response = await gemini.models.generateContent({
        model: modelUsed,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
        },
      });

      if (userId) {
        await logGeminiUsage({
          userId,
          endpoint: "POST /api/papers/ingest",
          modelUsed,
          usageMetadata: response.usageMetadata,
        });
      }

      const responseText = response.text || "[]";
      const parsed = JSON.parse(responseText);
      const validated = z.array(McqQuestionSchema).parse(parsed);

      return validated.map((q) => ({
        question_number: q.question_number,
        mcq_correct_option: q.mcq_correct_option,
        max_marks: 1,
      }));
    } catch (err) {
      console.warn("Gemini MCQ parsing fallback failed:", err);
    }
  }

  // Return whatever deterministic matches were found (even if partial)
  const sorted = Array.from(foundMap.entries()).sort((a, b) => a[0] - b[0]);
  return sorted.map(([num, opt]) => ({
    question_number: String(num),
    mcq_correct_option: opt,
    max_marks: 1,
  }));
}
