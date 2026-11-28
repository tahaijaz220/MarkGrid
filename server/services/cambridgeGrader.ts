import { z } from "zod";
import { getGeminiClient } from "../lib/geminiClient.js";
import {
  discoverLiveFallbackModels,
  getGeminiFallbackModels,
  getGeminiModelAppeal,
  getGeminiModelGrader,
} from "../config/models.js";
import { fetchUserAnswerImages, type InlineImagePart } from "./r2MediaService.js";
import { loadPaperQpContext, type QuestionPaperContext } from "./qpContextService.js";
import { logGeminiUsage } from "./usageLogger.js";
import type { PaperRecord, QuestionRecord } from "../routes/papers.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";

export const GapCategorySchema = z.enum([
  "none",
  "conceptual",
  "missing_keyword",
  "arithmetic_algebra",
  "skipped_working",
  "unit_sigfig",
  "misread_question",
]);

export const MarkItemSchema = z.object({
  code: z.string().min(1),
  earned: z.number().nonnegative(),
  max: z.number().positive(),
  status: z.enum(["earned", "partial", "missed"]),
  reason: z.string().min(1),
});

export const RedPenMarkSchema = z.object({
  type: z.enum(["tick", "cross", "circle_score", "underline", "margin_note"]),
  page_number: z.number().int().min(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  label: z.string().min(1),
});

export const MarkBreakdownSchema = z.object({
  mark_items: z.array(MarkItemSchema).min(1),
  earned_marks: z.number().nonnegative(),
  matched_keywords: z.array(z.string()),
  missing_keywords: z.array(z.string()),
  gap_category: GapCategorySchema,
  feedback_text: z.string().min(1),
  examiner_trap_note: z.string().nullable(),
  red_pen_marks: z.array(RedPenMarkSchema).default([]),
});

export const AppealBreakdownSchema = MarkBreakdownSchema.extend({
  appeal_decision: z.enum(["upheld", "adjusted", "rejected"]),
  appeal_rationale: z.string().min(1),
});

export type MarkItem = z.infer<typeof MarkItemSchema>;
export type RedPenMark = z.infer<typeof RedPenMarkSchema>;
export type MarkBreakdown = z.infer<typeof MarkBreakdownSchema>;
export type AppealBreakdown = z.infer<typeof AppealBreakdownSchema>;

export interface StructuredGradeResult {
  earned_marks: number;
  mark_breakdown: MarkBreakdown;
  missing_keywords: string[];
  gap_category: QuestionResponseRecord["gap_category"];
  feedback_text: string;
  examiner_trap_note: string | null;
  model_used: string;
}

export interface AppealHistoryEntry {
  timestamp: string;
  dispute_note: string;
  previous_marks: number;
  new_marks: number;
  decision: "upheld" | "adjusted" | "rejected";
  rationale: string;
  model_used: string;
}

const CAMBRIDGE_EXAMINER_SYSTEM_PROMPT = `You are a Principal Cambridge International A-Level Examiner.
Grade the student's script strictly against the official Cambridge Mark Scheme and Examiner Report.

OFFICIAL CAMBRIDGE MARKING RULES (MANDATORY):
1. Mark Code Meanings:
   - M (Method): Awarded for applying a valid mathematical or scientific method/substitution. If a student uses a valid alternative method not shown verbatim in the Mark Scheme, award M and subsequent marks fairly.
   - A (Accuracy): Strictly DEPENDENT on the preceding M mark(s) (dep). Do NOT award an A mark if the associated M mark was not earned (unless specifically marked independent).
   - B (Independent): Awarded independently of method for a stated fact, graph feature, or deduction.
   - C (Communication / Context): Awarded for clear explanation, statement, or conclusion in context.
   - FT / ecf (Follow Through / Error Carried Forward): Award FT/ecf marks when the student correctly applies a valid procedure to an earlier incorrect intermediate value, unless the MS states "no ecf" or "cao".
2. Cambridge Shorthand Rules:
   - OWTTE ("or words to that effect"): Accept equivalent scientific phrasing capturing the core physical/logical meaning.
   - cao ("correct answer only"): Strict exact answer required.
   - awrt ("answers which round to"): Accept values rounding to the target at specified precision.
   - oe ("or equivalent"): Accept equivalent algebraic forms, fractions, decimals, or vector forms.
   - soi ("seen or implied"): Award the mark if the intermediate step/formula is clearly implied by subsequent working.
   - dep ("dependent"): Only award if the prerequisite mark code is earned.
3. Keywords Check:
   - Explicitly compare the student's written/handwritten wording against the list of mandatory Mark Scheme keywords (ms_keywords).
   - List exact matched phrases in matched_keywords and omitted/missed phrases in missing_keywords.
4. Examiner Report Traps:
   - When er_commentary is provided, check if the student committed the exact pitfall described by the Chief Examiner and summarize it in examiner_trap_note; otherwise set examiner_trap_note to null.
5. Gap Classification:
   - If all marks are earned (earned_marks == max_marks), gap_category MUST be "none".
   - Otherwise classify the primary reason marks were lost into ONE of: "conceptual", "missing_keyword", "arithmetic_algebra", "skipped_working", "unit_sigfig", or "misread_question".
6. Arithmetic Consistency:
   - Ensure mark_items reflect each mark code in the question and sum cleanly to earned_marks (between 0 and max_marks).
7. Teacher Red-Pen Spatial Grading Marks (red_pen_marks):
   - Mark the student's script directly using normalized page coordinates (x, y in [0.05..0.95], page_number from the question's QP page numbers) just like a human teacher grading with a red pen:
     - Place "tick" marks (e.g. label "M1", "B1", "A1") near valid working lines or correct answers.
     - Place "cross" marks (e.g. label "A1", "C1") next to errors or missed steps.
     - Place concise "margin_note" annotations (e.g. "Missing: path difference" or "Check units") near the right side of the working area.
     - Place ONE "circle_score" mark (e.g. label "2/3") at the top-right of the question region (x around 0.86).
8. Graphs, Sketches, Diagrams & Printed Figures (CRITICAL):
   - NEVER mark, critique, or award marks for printed graphs, diagrams, curves, axes, tables, or figures that are already part of the Cambridge Question Paper prompt.
   - When BOTH a "PURE STUDENT INK ONLY" image and a "COMPOSITE PAGE + INK" image are provided for a page, treat "PURE STUDENT INK ONLY" as the strict ground truth of what the student actually wrote or drew. If a graph line, curve, label, or diagram exists only in "COMPOSITE PAGE + INK" and is ABSENT in "PURE STUDENT INK ONLY", it is printed on the exam paper — NOT drawn by the student.
   - When a question requires drawing, sketching, or plotting on a graph/diagram (e.g. sketch a curve, draw line of best fit, draw tangent/vector/ray/circuit, plot points), grade strictly from the student's visual strokes in "PURE STUDENT INK ONLY" aligned over the printed axes/scales in "COMPOSITE PAGE + INK" (shape, gradient, intercept, asymptote, curvature, plotted points, labels). Do NOT look for or penalize missing typed/written sentences when the question expects a drawn graph or diagram.
   - STRICT INTERVAL-BY-INTERVAL GRAPH VERIFICATION: Whenever a Reference Question Paper PDF or multi-page stem is attached (containing earlier source figures like Figure 1.1 or prior data), FIRST derive the exact physics/math shape required on every marked axis interval (e.g., t = 0..10, 10..35, 35..40, 40..80), turning-point/peak x-positions, intercepts, and curvature/concavity (increasing gradient / constant gradient / decreasing gradient / concave up vs concave down). Then inspect EVERY interval of the student's drawn curve in "PURE STUDENT INK ONLY":
     * If the student's peak/maximum/turning point lands at the WRONG x/t position (e.g. peak at t = 35 instead of t = 40), DENY that peak/position mark and state the error!
     * If ANY interval slopes the wrong direction (decreasing when it must increase) or has the wrong curvature/concavity or sharp wrong cusp, DENY the shape/gradient mark(s) for that interval and place a red "cross" right over the wrong section of the curve! NEVER award full marks when half of a drawn graph has the wrong shape or turning point.
9. Complete Answer Inspection Across Multi-Page Scripts:
   - Carefully inspect ALL attached images for the full question region (including working continued below or across attached continuation pages) before concluding any step was skipped or left blank.
10. Tick-Box Tables, Answer Lines & Pre-Labeled Units/Axes:
   - For tick-box or matching tables (e.g., classifying quantities as scalar vs vector), evaluate where the student placed handwritten ticks/crosses in "PURE STUDENT INK ONLY" aligned with table columns in "COMPOSITE PAGE + STUDENT INK". Do NOT penalize or list printed table row words (e.g., "amplitude", "power", "force", "momentum") inside missing_keywords.
   - When the Question Paper answer line already prints the unit or axis label (e.g., "distance = ........... m", "speed = ........... m s^-1", or axis "40 s"), a handwritten number on that line (e.g., "390" or "8.7") satisfies the mark without rewriting the printed unit.
   - Only include phrases in missing_keywords when a prose/explanation mark explicitly required a technical phrase that the student omitted. For tick-box tables, numerical calculations, and sketched graphs where the student drew on the paper, leave missing_keywords empty ([]).`;

/**
 * Ensures mark_items arithmetic, status labels, bounds, and gap_category invariants always hold.
 */
export function reconcileMarkBreakdown(
  raw: Omit<MarkBreakdown, "red_pen_marks"> & { red_pen_marks?: RedPenMark[] },
  maxMarks: number,
): MarkBreakdown {
  const cleanMax = Math.max(1, maxMarks);
  const clampedItems: MarkItem[] = raw.mark_items.map((item) => {
    const itemMax = Math.max(0.5, item.max);
    const itemEarned = Math.min(itemMax, Math.max(0, Math.round(item.earned * 100) / 100));
    let status: MarkItem["status"] = "missed";
    if (itemEarned >= itemMax) {
      status = "earned";
    } else if (itemEarned > 0) {
      status = "partial";
    }
    return {
      ...item,
      max: itemMax,
      earned: itemEarned,
      status,
    };
  });

  const itemEarnedSum = clampedItems.reduce((acc, item) => acc + item.earned, 0);
  const roundedEarned = Math.min(cleanMax, Math.max(0, Math.round(itemEarnedSum * 100) / 100));

  let gapCategory = raw.gap_category;
  let missingKeywords = raw.missing_keywords;
  if (roundedEarned >= cleanMax) {
    gapCategory = "none";
    missingKeywords = [];
  } else if (gapCategory === "none") {
    gapCategory = raw.missing_keywords.length > 0 ? "missing_keyword" : "conceptual";
  }

  return {
    mark_items: clampedItems,
    earned_marks: roundedEarned,
    matched_keywords: raw.matched_keywords,
    missing_keywords: missingKeywords,
    gap_category: gapCategory,
    feedback_text: raw.feedback_text,
    examiner_trap_note: raw.examiner_trap_note,
    red_pen_marks: raw.red_pen_marks ?? [],
  };
}

/**
 * Ensures every graded question has authentic teacher red-pen marks positioned on its PDF page
 * so the graded script renders as if marked directly by a human examiner with a red pen.
 */
export function ensureTeacherRedPenMarks(
  breakdown: MarkBreakdown,
  question: Pick<QuestionRecord, "question_number" | "page_numbers" | "max_marks" | "order_index">,
): RedPenMark[] {
  const defaultPage = Math.max(1, question.page_numbers[0] ?? 1);
  const maxMarks = Math.max(1, question.max_marks);

  if (breakdown.red_pen_marks && breakdown.red_pen_marks.length > 0) {
    const cleaned = breakdown.red_pen_marks.map((m) => ({
      ...m,
      page_number: m.page_number >= 1 ? m.page_number : defaultPage,
      x: Math.min(0.94, Math.max(0.04, m.x)),
      y: Math.min(0.94, Math.max(0.05, m.y)),
    }));
    const hasScoreCircle = cleaned.some((m) => m.type === "circle_score");
    if (!hasScoreCircle) {
      cleaned.push({
        type: "circle_score",
        page_number: defaultPage,
        x: 0.87,
        y: Math.min(0.88, 0.14 + (question.order_index % 4) * 0.21),
        label: `${breakdown.earned_marks}/${maxMarks}`,
      });
    }
    return cleaned;
  }

  const slotIndex = question.order_index % 4;
  const baseY = 0.15 + slotIndex * 0.21;
  const synthesized: RedPenMark[] = [];

  // 1. Teacher circled question score in right margin
  synthesized.push({
    type: "circle_score",
    page_number: defaultPage,
    x: 0.87,
    y: baseY,
    label: `${breakdown.earned_marks}/${maxMarks}`,
  });

  // 2. Red ticks and crosses for individual mark codes
  breakdown.mark_items.slice(0, 5).forEach((item, idx) => {
    synthesized.push({
      type: item.earned > 0 ? "tick" : "cross",
      page_number: defaultPage,
      x: 0.71 + (idx % 2) * 0.06,
      y: Math.min(0.91, baseY + 0.03 + idx * 0.032),
      label: item.code,
    });
  });

  // 3. Margin note or missing keyword callout if marks were lost
  if (breakdown.missing_keywords.length > 0) {
    synthesized.push({
      type: "margin_note",
      page_number: defaultPage,
      x: 0.56,
      y: Math.min(0.93, baseY + 0.1),
      label: `Missing: ${breakdown.missing_keywords.slice(0, 2).join(", ")}`,
    });
  } else if (breakdown.earned_marks < maxMarks && breakdown.feedback_text) {
    const snippet =
      breakdown.feedback_text.length > 52
        ? `${breakdown.feedback_text.slice(0, 49)}...`
        : breakdown.feedback_text;
    synthesized.push({
      type: "margin_note",
      page_number: defaultPage,
      x: 0.56,
      y: Math.min(0.93, baseY + 0.1),
      label: snippet,
    });
  }

  return synthesized;
}

function describeImageRole(objectKey: string): string {
  const inkMatch = objectKey.match(/-ink-p(\d+)\//);
  if (inkMatch?.[1]) {
    return `[IMAGE — PURE STUDENT INK ONLY (Page ${inkMatch[1]}): Contains ONLY the student's drawn/handwritten strokes on blank white background. Lines/curves absent from this layer are printed Question Paper figures, NOT student work.]`;
  }
  const scriptMatch = objectKey.match(/-script-p(\d+)\//);
  if (scriptMatch?.[1]) {
    return `[IMAGE — COMPOSITE PAGE + STUDENT INK (Page ${scriptMatch[1]}): Shows printed Cambridge Question Paper page ${scriptMatch[1]} (questions, printed axes, reference graphs) with the student's ink overlaid in exact spatial position.]`;
  }
  return `[IMAGE — STUDENT UPLOADED WORKING PHOTO (${objectKey.split("/").pop() ?? "sheet"}): Photo/crop of the student's handwritten or drawn solution.]`;
}

function buildQuestionPrompt(params: {
  paperCode: string;
  question: QuestionRecord;
  studentText?: string | null;
  images: InlineImagePart[];
  qpContext?: QuestionPaperContext | null;
}): string {
  const { paperCode, question, studentText, images, qpContext } = params;
  const hasInkIsolation = images.some((img) => /-ink-p\d+\//.test(img.objectKey));
  return `Cambridge Paper: ${paperCode}
Question: ${question.question_number} | Topic: ${question.topic_tag || "General"} | Max Marks: ${question.max_marks} | QP Page(s): ${question.page_numbers.join(", ") || "1"}
${
  qpContext?.qpStemText
    ? `\nFull Question Paper Prompt & Preceding Sub-Part Context (Pages ${qpContext.contextPages.join(", ")}):\n${qpContext.qpStemText}\n`
    : ""
}
Official Mark Scheme:
${question.ms_text || "No mark scheme text provided."}

Official Mark Codes:
${question.ms_mark_codes.length > 0 ? question.ms_mark_codes.join(", ") : `Allocate ${question.max_marks} marks appropriately (e.g. M1/A1/B1).`}

Mandatory Mark Scheme Keywords (bold/underlined phrases):
${question.ms_keywords.length > 0 ? question.ms_keywords.join("; ") : "None explicitly listed."}

Examiner Report Commentary:
${question.er_commentary || "None provided."}

Student Typed / LaTeX Answer:
${studentText && studentText.trim().length > 0 ? studentText.trim() : "(None typed — if the student drew/wrote directly on the paper, evaluate the attached script & ink images below.)"}

Student Handwritten / Drawn Pages Attached: ${images.length} image(s) attached inline with explicit role headers.
${
  hasInkIsolation
    ? `IMPORTANT GRAPH & SCRIPT SEPARATION:
- Both "COMPOSITE PAGE + STUDENT INK" and "PURE STUDENT INK ONLY" layers are attached.
- Verify every drawn line/curve/label/calculation against "PURE STUDENT INK ONLY" so you NEVER grade printed Question Paper graphs or diagrams as student answers.
- If Question ${question.question_number} asks to draw, plot, or sketch a graph/diagram, verify EVERY interval, peak/turning-point position, slope direction, and curvature against the source question/figure AND Official Mark Scheme before awarding marks.`
    : `Note: Inspect all attached student working images thoroughly for Question ${question.question_number} (including drawn graphs/diagrams, plotted points, equations, and annotations).`
}
Place red_pen_marks coordinates (x, y) over Question ${question.question_number}'s working/graph area on page_number ${question.page_numbers[0] ?? 1}.`;
}

function buildMultimodalParts(
  promptText: string,
  images: InlineImagePart[],
  qpContext?: QuestionPaperContext | null,
) {
  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: promptText }];

  if (qpContext?.pdfBase64) {
    parts.push({
      text: `[REFERENCE QUESTION PAPER PDF — Context Pages ${qpContext.contextPages.join(", ")}]: Original blank Question Paper PDF attached solely so you can read earlier figures/graphs (e.g. Figure 1.1 on an earlier page) and question wording. NEVER mark or credit figures inside this reference PDF as student work.`,
    });
    parts.push({
      inlineData: {
        mimeType: "application/pdf",
        data: qpContext.pdfBase64,
      },
    });
  }

  for (const img of images) {
    parts.push({ text: describeImageRole(img.objectKey) });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64Data,
      },
    });
  }
  return parts;
}

function isTransientOverloadError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = "status" in err ? (err as { status?: number }).status : undefined;
  const msg = "message" in err && typeof (err as { message?: unknown }).message === "string"
    ? (err as { message: string }).message
    : "";
  // Offline DNS failures ("fetch failed" / ENOTFOUND) are not transient server load spikes
  if (msg.includes("fetch failed") || msg.includes("ENOTFOUND")) {
    return false;
  }
  return (
    status === 503 ||
    status === 429 ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

function isRetryableModelError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = "status" in err ? (err as { status?: number }).status : undefined;
  const msg = "message" in err && typeof (err as { message?: unknown }).message === "string"
    ? (err as { message: string }).message
    : "";
  return (
    status === 404 ||
    status === 503 ||
    status === 429 ||
    msg.includes("NOT_FOUND") ||
    msg.includes("not found for API version") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("fetch failed")
  );
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calls Gemini with structured JSON schema, Zod validation (+ 1 retry on schema mismatch),
 * jittered backoff on HTTP 503/429 spikes, static fallback models, and live model discovery.
 */
async function generateValidatedWithRetry<TSchema extends z.ZodTypeAny>(params: {
  userId: string;
  endpoint: string;
  model: string;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  schema: TSchema;
  systemInstruction: string;
}): Promise<{ parsed: z.infer<TSchema>; modelUsed: string }> {
  const gemini = getGeminiClient();
  if (!gemini) {
    throw new Error("Gemini client not configured");
  }

  const jsonSchema = z.toJSONSchema(params.schema);
  const triedModels = new Set<string>();
  const initialCandidates = getGeminiFallbackModels(params.model);
  let lastError: unknown = null;

  const tryCandidateList = async (
    candidates: string[],
  ): Promise<{ parsed: z.infer<TSchema>; modelUsed: string } | null> => {
    for (const activeModel of candidates) {
      if (triedModels.has(activeModel)) continue;
      triedModels.add(activeModel);

      let modelUnavailable = false;
      let overloadRetriesLeft = 1;

      for (let attemptIdx = 0; attemptIdx < 2; attemptIdx++) {
        const attemptParts =
          attemptIdx === 0
            ? params.parts
            : [
                ...params.parts,
                {
                  text: `\n\nPREVIOUS OUTPUT FAILED SCHEMA VALIDATION (${
                    lastError instanceof Error ? lastError.message : "Invalid JSON structure"
                  }). Output ONLY valid JSON matching the exact required schema.`,
                },
              ];

        try {
          const aiRes = await gemini.models.generateContent({
            model: activeModel,
            contents: [{ role: "user", parts: attemptParts }],
            config: {
              systemInstruction: params.systemInstruction,
              temperature: 0.1,
              responseMimeType: "application/json",
              responseJsonSchema: jsonSchema,
            },
          });

          await logGeminiUsage({
            userId: params.userId,
            endpoint: params.endpoint,
            modelUsed: activeModel,
            usageMetadata: aiRes.usageMetadata,
          });

          const rawText = aiRes.text ?? "";
          const parsedJson: unknown = JSON.parse(rawText);
          return {
            parsed: params.schema.parse(parsedJson),
            modelUsed: activeModel,
          };
        } catch (err) {
          lastError = err;
          if (isTransientOverloadError(err) && overloadRetriesLeft > 0) {
            overloadRetriesLeft -= 1;
            const jitter = Math.floor(Math.random() * 350);
            await delayMs(650 + jitter);
            attemptIdx -= 1; // retry same attemptIdx after transient 503/429 backoff
            continue;
          }
          if (isRetryableModelError(err)) {
            modelUnavailable = true;
            break;
          }
        }
      }

      if (!modelUnavailable) {
        break;
      }
    }
    return null;
  };

  const firstPass = await tryCandidateList(initialCandidates);
  if (firstPass) return firstPass;

  // Discover active generateContent models on this API key if static candidates were unavailable
  if (lastError && isRetryableModelError(lastError)) {
    const discovered = await discoverLiveFallbackModels(gemini);
    const secondPass = await tryCandidateList(discovered);
    if (secondPass) return secondPass;
  }

  throw lastError instanceof Error ? lastError : new Error("Failed Zod validation after retry");
}

function deterministicFallbackStructuredGrade(
  question: QuestionRecord,
  studentText: string,
  hasImages: boolean,
): StructuredGradeResult {
  const filteredCodes = question.ms_mark_codes.filter((c) => /^[MABCFT]/i.test(c));
  const codes =
    filteredCodes.length > 0
      ? filteredCodes
      : Array.from({ length: Math.max(1, question.max_marks) }, (_, i) => `B1_${i + 1}`);

  const totalCodes = Math.max(1, codes.length);
  const perCodeMax = Math.round((question.max_marks / totalCodes) * 100) / 100;

  if (!studentText.trim() && !hasImages) {
    const items: MarkItem[] = codes.map((code) => ({
      code,
      earned: 0,
      max: perCodeMax,
      status: "missed",
      reason: "No student working submitted for this question.",
    }));

    const breakdown: MarkBreakdown = {
      mark_items: items,
      earned_marks: 0,
      matched_keywords: [],
      missing_keywords: question.ms_keywords,
      gap_category: "skipped_working",
      feedback_text: "No answer submitted.",
      examiner_trap_note: question.er_commentary ?? null,
      red_pen_marks: [],
    };
    breakdown.red_pen_marks = ensureTeacherRedPenMarks(breakdown, question);

    return {
      earned_marks: 0,
      mark_breakdown: breakdown,
      missing_keywords: question.ms_keywords,
      gap_category: "skipped_working",
      feedback_text: "No answer submitted.",
      examiner_trap_note: question.er_commentary ?? null,
      model_used: "deterministic-unanswered",
    };
  }

  // Fallback keyword overlap when Gemini API key is absent (dev mode without key)
  const lowerAns = studentText.toLowerCase();
  const matchedKeywords = question.ms_keywords.filter((kw) =>
    lowerAns.includes(kw.toLowerCase()),
  );
  const missingKeywords = question.ms_keywords.filter(
    (kw) => !lowerAns.includes(kw.toLowerCase()),
  );

  const items: MarkItem[] = codes.map((code, idx) => {
    const awarded = idx === 0 && (matchedKeywords.length > 0 || hasImages) ? perCodeMax : 0;
    return {
      code,
      earned: awarded,
      max: perCodeMax,
      status: awarded > 0 ? "earned" : "missed",
      reason:
        awarded > 0
          ? "Local dev fallback check: working/keyword detected."
          : "Local dev fallback check: configure GEMINI_API_KEY for full multimodal grading.",
    };
  });

  const rawBreakdown: MarkBreakdown = {
    mark_items: items,
    earned_marks: items.reduce((s, i) => s + i.earned, 0),
    matched_keywords: matchedKeywords,
    missing_keywords: missingKeywords,
    gap_category: missingKeywords.length > 0 ? "missing_keyword" : "conceptual",
    feedback_text:
      "Graded in offline fallback mode (GEMINI_API_KEY not configured). Set GEMINI_API_KEY for full Cambridge multimodal script evaluation.",
    examiner_trap_note: question.er_commentary ?? null,
    red_pen_marks: [],
  };

  const reconciled = reconcileMarkBreakdown(rawBreakdown, question.max_marks);
  reconciled.red_pen_marks = ensureTeacherRedPenMarks(reconciled, question);
  return {
    earned_marks: reconciled.earned_marks,
    mark_breakdown: reconciled,
    missing_keywords: reconciled.missing_keywords,
    gap_category: reconciled.gap_category,
    feedback_text: reconciled.feedback_text,
    examiner_trap_note: reconciled.examiner_trap_note,
    model_used: "offline-fallback",
  };
}

/**
 * Orders attached object keys so that for every annotated page, Gemini receives BOTH:
 * 1) The composite `-script-pN` page+ink image (printed axes/text context)
 * 2) The isolated `-ink-pN` pure-ink layer (strict proof of what the student drew vs printed QP graphs)
 * followed by any uploaded physical-paper photos.
 */
export function selectImageKeysForGrader(objectKeys: string[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const pushUnique = (key: string) => {
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  };

  const pageNumbers = new Set<number>();
  for (const key of objectKeys) {
    const m = key.match(/-(?:script|ink)-p(\d+)\//);
    if (m?.[1]) {
      pageNumbers.add(parseInt(m[1], 10));
    }
  }

  for (const page of Array.from(pageNumbers).sort((a, b) => a - b)) {
    for (const key of objectKeys) {
      if (new RegExp(`-script-p${page}\/`).test(key)) pushUnique(key);
    }
    for (const key of objectKeys) {
      if (new RegExp(`-ink-p${page}\/`).test(key)) pushUnique(key);
    }
  }

  for (const key of objectKeys) {
    pushUnique(key);
  }

  return ordered;
}

/**
 * Grades a single structured Cambridge question using multimodal Gemini (@google/genai) + private R2 answer images.
 */
export async function gradeStructuredQuestion(params: {
  userId: string;
  paperCode: string;
  question: QuestionRecord;
  response?: QuestionResponseRecord;
  extraObjectKeys?: string[];
  paper?: PaperRecord;
  allQuestions?: QuestionRecord[];
  qpContext?: QuestionPaperContext | null;
}): Promise<StructuredGradeResult> {
  const {
    userId,
    paperCode,
    question,
    response,
    extraObjectKeys = [],
    paper,
    allQuestions,
    qpContext: providedContext,
  } = params;
  const studentText = response?.answer_text ?? "";
  const rawKeys = Array.from(
    new Set([...(response?.answer_object_keys ?? []), ...extraObjectKeys]),
  );
  const objectKeys = selectImageKeysForGrader(rawKeys);

  if (!studentText.trim() && objectKeys.length === 0) {
    return deterministicFallbackStructuredGrade(question, "", false);
  }

  // Fetch images securely from R2 / local dev storage (enforces user ownership)
  const images = await fetchUserAnswerImages(userId, objectKeys);

  const gemini = getGeminiClient();
  const graderModel = getGeminiModelGrader();

  if (!gemini) {
    return deterministicFallbackStructuredGrade(question, studentText, images.length > 0);
  }

  let qpContext = providedContext ?? null;
  if (qpContext === null && providedContext === undefined && paper?.qp_object_key) {
    const loader = await loadPaperQpContext({
      userId,
      paper,
      questions: allQuestions ?? [question],
    });
    qpContext = loader.getContextForQuestion(question);
  }

  const promptText = buildQuestionPrompt({
    paperCode,
    question,
    studentText,
    images,
    qpContext,
  });

  const parts = buildMultimodalParts(promptText, images, qpContext);

  const { parsed: validated, modelUsed } = await generateValidatedWithRetry({
    userId,
    endpoint: "POST /api/attempts/:id/grade",
    model: graderModel,
    parts,
    schema: MarkBreakdownSchema,
    systemInstruction: CAMBRIDGE_EXAMINER_SYSTEM_PROMPT,
  });

  const reconciled = reconcileMarkBreakdown(validated, question.max_marks);
  reconciled.red_pen_marks = ensureTeacherRedPenMarks(reconciled, question);

  return {
    earned_marks: reconciled.earned_marks,
    mark_breakdown: reconciled,
    missing_keywords: reconciled.missing_keywords,
    gap_category: reconciled.gap_category,
    feedback_text: reconciled.feedback_text,
    examiner_trap_note: reconciled.examiner_trap_note,
    model_used: modelUsed,
  };
}

/**
 * Re-evaluates a graded question response using GEMINI_MODEL_APPEAL (gemini-3.5-flash)
 * with full question/MS/student working/previous grade/dispute note context.
 */
export async function appealQuestionResponse(params: {
  userId: string;
  paperCode: string;
  question: QuestionRecord;
  response: QuestionResponseRecord;
  disputeNote: string;
  paper?: PaperRecord;
  allQuestions?: QuestionRecord[];
}): Promise<{
  result: StructuredGradeResult;
  appealEntry: AppealHistoryEntry;
}> {
  const { userId, paperCode, question, response, disputeNote, paper, allQuestions } = params;
  const studentText = response.answer_text ?? "";
  const objectKeys = selectImageKeysForGrader(response.answer_object_keys ?? []);
  const images = await fetchUserAnswerImages(userId, objectKeys);
  const previousMarks = response.earned_marks ?? 0;

  const gemini = getGeminiClient();
  const appealModel = getGeminiModelAppeal();

  if (!gemini) {
    const existingBreakdown = (response.mark_breakdown as MarkBreakdown | null) ??
      deterministicFallbackStructuredGrade(question, studentText, images.length > 0).mark_breakdown;
    const preservedResult: StructuredGradeResult = {
      earned_marks: previousMarks,
      mark_breakdown: existingBreakdown,
      missing_keywords: response.missing_keywords ?? [],
      gap_category: response.gap_category,
      feedback_text: response.feedback_text ?? "Appeal unavailable offline (GEMINI_API_KEY not configured).",
      examiner_trap_note: response.examiner_trap_note ?? null,
      model_used: response.model_used ?? "offline-fallback",
    };
    const entry: AppealHistoryEntry = {
      timestamp: new Date().toISOString(),
      dispute_note: disputeNote,
      previous_marks: previousMarks,
      new_marks: previousMarks,
      decision: "rejected",
      rationale: "GEMINI_API_KEY is not configured on the server; original grade was preserved.",
      model_used: "offline-fallback",
    };
    return { result: preservedResult, appealEntry: entry };
  }

  let qpContext: QuestionPaperContext | null = null;
  if (paper?.qp_object_key) {
    const loader = await loadPaperQpContext({
      userId,
      paper,
      questions: allQuestions ?? [question],
    });
    qpContext = loader.getContextForQuestion(question);
  }

  const appealPrompt = `${buildQuestionPrompt({
    paperCode,
    question,
    studentText,
    images,
    qpContext,
  })}

--- APPEAL / RE-CHECK REQUEST ---
Previous Score Awarded: ${previousMarks} / ${question.max_marks}
Previous Mark Breakdown: ${JSON.stringify(response.mark_breakdown ?? {})}
Previous Examiner Feedback: ${response.feedback_text ?? "None"}

Student's Dispute Note:
"${disputeNote}"

Instructions for Senior Re-Marking Examiner:
1. Carefully re-examine the student's working (including alternative methods, ECF/FT, soi, OWTTE, or misread handwriting in the attached images) specifically addressing the student's dispute note and verifying against any earlier Reference Question Paper figures/graphs.
2. Decide whether the appeal is "upheld" (score increases as requested), "adjusted" (partial change in mark items), or "rejected" (previous mark was accurate per Cambridge MS).
3. Return complete updated mark_items, earned_marks, matched_keywords, missing_keywords, gap_category, feedback_text, examiner_trap_note, appeal_decision, and appeal_rationale.`;

  const parts = buildMultimodalParts(appealPrompt, images, qpContext);

  const { parsed: validatedAppeal, modelUsed } = await generateValidatedWithRetry({
    userId,
    endpoint: "POST /api/responses/:id/appeal",
    model: appealModel,
    parts,
    schema: AppealBreakdownSchema,
    systemInstruction: CAMBRIDGE_EXAMINER_SYSTEM_PROMPT,
  });

  const reconciled = reconcileMarkBreakdown(validatedAppeal, question.max_marks);
  reconciled.red_pen_marks = ensureTeacherRedPenMarks(reconciled, question);

  const entry: AppealHistoryEntry = {
    timestamp: new Date().toISOString(),
    dispute_note: disputeNote,
    previous_marks: previousMarks,
    new_marks: reconciled.earned_marks,
    decision: validatedAppeal.appeal_decision,
    rationale: validatedAppeal.appeal_rationale,
    model_used: modelUsed,
  };

  return {
    result: {
      earned_marks: reconciled.earned_marks,
      mark_breakdown: reconciled,
      missing_keywords: reconciled.missing_keywords,
      gap_category: reconciled.gap_category,
      feedback_text: reconciled.feedback_text,
      examiner_trap_note: reconciled.examiner_trap_note,
      model_used: modelUsed,
    },
    appealEntry: entry,
  };
}
