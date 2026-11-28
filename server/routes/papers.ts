import { Hono } from "hono";
import { z } from "zod";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { aiRateLimitMiddleware } from "../middleware/aiRateLimit.js";
import { r2DeleteObject } from "../lib/r2Client.js";
import {
  deleteR2Json,
  readR2Json,
  shouldUseR2Persistence,
  userDbKey,
  writeR2Json,
} from "../lib/r2DataStore.js";
import { formatErrorEnvelope } from "../lib/errors.js";
import { parseMcqMarkScheme } from "../services/mcqParser.js";
import { chunkStructuredPaper, type ParsedQuestionRow } from "../services/paperChunker.js";

export const paperRoutes = new Hono<AuthContext>();

paperRoutes.use("*", authMiddleware);
paperRoutes.use("/ingest", aiRateLimitMiddleware);

export interface PaperRecord {
  id: string;
  user_id: string;
  subject_id: string;
  paper_code: string;
  paper_type: "mcq" | "structured";
  year: number;
  session: string;
  variant: string;
  total_marks: number;
  duration_minutes: number;
  qp_object_key: string;
  ms_object_key: string;
  er_object_key?: string | null;
  grade_thresholds?: Record<string, number> | null;
  parsed_status: "pending" | "parsing" | "parsed" | "failed";
  created_at: string;
  updated_at: string;
}

export interface QuestionRecord {
  id: string;
  paper_id: string;
  question_number: string;
  page_numbers: number[];
  max_marks: number;
  topic_tag: string;
  ms_text: string;
  ms_keywords: string[];
  ms_mark_codes: string[];
  er_commentary?: string | null;
  mcq_correct_option?: string | null;
  order_index: number;
  created_at: string;
}

// In-memory store for development/testing fallback
export const devPapersStore = new Map<string, PaperRecord[]>();
export const devQuestionsStore = new Map<string, QuestionRecord[]>();

const IngestPaperSchema = z.object({
  subjectId: z.string().min(1, "subjectId is required"),
  paperCode: z.string().min(1, "paperCode is required"), // e.g. "9702/22/M/J/26"
  paperType: z.enum(["mcq", "structured"]),
  year: z.number().int().min(2000).max(2035),
  session: z.string().default("m_j"),
  variant: z.string().default("22"),
  durationMinutes: z.number().int().positive().default(75),
  qpObjectKey: z.string().min(1, "qpObjectKey is required"),
  msObjectKey: z.string().min(1, "msObjectKey is required"),
  erObjectKey: z.string().optional().nullable(),
  gradeThresholds: z.record(z.string(), z.number()).optional().nullable(),
  qpTextPages: z.array(z.string()).default([]),
  msTextPages: z.array(z.string()).default([]),
  erTextPages: z.array(z.string()).default([]),
});

const UpdateQuestionSchema = z.object({
  question_number: z.string().optional(),
  page_numbers: z.array(z.number()).optional(),
  max_marks: z.number().positive().optional(),
  topic_tag: z.string().optional(),
  ms_text: z.string().optional(),
  ms_keywords: z.array(z.string()).optional(),
  ms_mark_codes: z.array(z.string()).optional(),
  mcq_correct_option: z.string().optional(),
  er_commentary: z.string().optional(),
});

/**
 * POST /api/papers/ingest
 * Primary pipeline: takes extracted text, runs auto-chunker, stores paper + questions.
 */
paperRoutes.post("/ingest", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json();
  const body = IngestPaperSchema.parse(rawBody);

  let parsedQuestions: ParsedQuestionRow[] = [];

  if (body.paperType === "mcq") {
    const fullMsText = body.msTextPages.join("\n\n");
    const mcqList = await parseMcqMarkScheme(fullMsText, user.id);
    parsedQuestions = mcqList.map((m, idx) => ({
      question_number: m.question_number,
      page_numbers: [Math.ceil((idx + 1) / 4) + 1],
      max_marks: 1,
      topic_tag: `Q${m.question_number}`,
      ms_text: `Correct option: ${m.mcq_correct_option}`,
      ms_mark_codes: ["B1"],
      ms_keywords: [],
      mcq_correct_option: m.mcq_correct_option,
      order_index: idx,
    }));
  } else {
    parsedQuestions = await chunkStructuredPaper(
      body.qpTextPages,
      body.msTextPages,
      body.erTextPages ?? [],
      user.id,
    );
  }

  // Calculate total marks from parsed questions
  const totalMarks = parsedQuestions.reduce((sum, q) => sum + q.max_marks, 0) || 60;
  const paperId = crypto.randomUUID();
  const now = new Date().toISOString();

  const paperRecord: PaperRecord = {
    id: paperId,
    user_id: user.id,
    subject_id: body.subjectId,
    paper_code: body.paperCode,
    paper_type: body.paperType,
    year: body.year,
    session: body.session,
    variant: body.variant,
    total_marks: totalMarks,
    duration_minutes: body.durationMinutes,
    qp_object_key: body.qpObjectKey,
    ms_object_key: body.msObjectKey,
    er_object_key: body.erObjectKey ?? null,
    grade_thresholds: body.gradeThresholds ?? null,
    parsed_status: "parsed",
    created_at: now,
    updated_at: now,
  };

  const questionRecords: QuestionRecord[] = parsedQuestions.map((q, idx) => ({
    id: crypto.randomUUID(),
    paper_id: paperId,
    question_number: q.question_number,
    page_numbers: q.page_numbers,
    max_marks: q.max_marks,
    topic_tag: q.topic_tag,
    ms_text: q.ms_text,
    ms_keywords: q.ms_keywords,
    ms_mark_codes: q.ms_mark_codes,
    er_commentary: q.er_commentary ?? null,
    mcq_correct_option: q.mcq_correct_option ?? null,
    order_index: q.order_index ?? idx,
    created_at: now,
  }));

  const userPapers = (await listUserPapers(user.id)).slice();
  userPapers.unshift(paperRecord);
  await saveUserPapers(user.id, userPapers);
  await savePaperQuestions(user.id, paperId, questionRecords);

  return c.json({ paper: paperRecord, questions: questionRecords }, 201);
});

export async function listUserPapers(userId: string): Promise<PaperRecord[]> {
  if (shouldUseR2Persistence()) {
    const papers = await readR2Json<PaperRecord[]>(userDbKey(userId, "papers.json"), []);
    devPapersStore.set(userId, papers);
    return papers;
  }
  return devPapersStore.get(userId) ?? [];
}

export async function saveUserPapers(userId: string, papers: PaperRecord[]): Promise<void> {
  devPapersStore.set(userId, papers);
  await writeR2Json(userDbKey(userId, "papers.json"), papers);
}

export async function listPaperQuestions(
  userId: string,
  paperId: string,
): Promise<QuestionRecord[]> {
  if (shouldUseR2Persistence()) {
    const questions = await readR2Json<QuestionRecord[]>(
      userDbKey(userId, `questions/${paperId}.json`),
      [],
    );
    devQuestionsStore.set(paperId, questions);
    return questions;
  }
  return devQuestionsStore.get(paperId) ?? [];
}

export async function savePaperQuestions(
  userId: string,
  paperId: string,
  questions: QuestionRecord[],
): Promise<void> {
  devQuestionsStore.set(paperId, questions);
  await writeR2Json(userDbKey(userId, `questions/${paperId}.json`), questions);
}

/**
 * GET /api/papers
 * Lists all papers for authenticated user with optional subject/type filters
 */
paperRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const subjectId = c.req.query("subjectId");
  const paperType = c.req.query("paperType");
  const year = c.req.query("year");

  let list = await listUserPapers(user.id);
  if (subjectId) list = list.filter((p) => p.subject_id === subjectId);
  if (paperType) list = list.filter((p) => p.paper_type === paperType);
  if (year) list = list.filter((p) => p.year === parseInt(year, 10));

  return c.json({ papers: list });
});

/**
 * GET /api/papers/:id
 * Fetches paper details and all its questions
 */
paperRoutes.get("/:id", async (c) => {
  const user = getAuthenticatedUser(c);
  const paperId = c.req.param("id");

  const userPapers = await listUserPapers(user.id);
  const paper = userPapers.find((p) => p.id === paperId);
  if (!paper) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Paper not found"), 404);
  }

  const questions = (await listPaperQuestions(user.id, paperId))
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  return c.json({ paper, questions });
});

/**
 * PATCH /api/papers/:id/questions/:questionId
 * Manual edit override for any question in the verification grid or paper view
 */
paperRoutes.patch("/:id/questions/:questionId", async (c) => {
  const user = getAuthenticatedUser(c);
  const paperId = c.req.param("id");
  const questionId = c.req.param("questionId");
  const rawBody = await c.req.json();
  const updates = UpdateQuestionSchema.parse(rawBody);

  const userPapers = await listUserPapers(user.id);
  const paper = userPapers.find((p) => p.id === paperId);
  if (!paper) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Paper not found"), 404);
  }

  const questions = (await listPaperQuestions(user.id, paperId)).slice();
  const qIdx = questions.findIndex((q) => q.id === questionId);
  if (qIdx === -1) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Question not found"), 404);
  }

  const existing = questions[qIdx]!;
  const merged: QuestionRecord = {
    ...existing,
    ...updates,
    page_numbers: updates.page_numbers ?? existing.page_numbers,
    ms_keywords: updates.ms_keywords ?? existing.ms_keywords,
    ms_mark_codes: updates.ms_mark_codes ?? existing.ms_mark_codes,
  };

  questions[qIdx] = merged;
  await savePaperQuestions(user.id, paperId, questions);

  return c.json({ question: merged });
});

/**
 * DELETE /api/papers/:id
 * Deletes paper, questions, and cleans up R2 objects
 */
paperRoutes.delete("/:id", async (c) => {
  const user = getAuthenticatedUser(c);
  const paperId = c.req.param("id");

  const userPapers = (await listUserPapers(user.id)).slice();
  const idx = userPapers.findIndex((p) => p.id === paperId);
  if (idx === -1) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "Paper not found"), 404);
  }

  const paperToDelete = userPapers[idx]!;
  userPapers.splice(idx, 1);
  await saveUserPapers(user.id, userPapers);
  devQuestionsStore.delete(paperId);
  await deleteR2Json(userDbKey(user.id, `questions/${paperId}.json`));

  const keysToDelete = [
    paperToDelete.qp_object_key,
    paperToDelete.ms_object_key,
    paperToDelete.er_object_key,
  ].filter(Boolean) as string[];

  for (const key of keysToDelete) {
    if (key.startsWith(`${user.id}/`)) {
      try {
        await r2DeleteObject(key);
      } catch (err) {
        console.warn("Failed to clean up R2 key on paper deletion:", key, err);
      }
    }
  }

  return c.json({ success: true, id: paperId });
});
