import { Hono } from "hono";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { formatErrorEnvelope } from "../lib/errors.js";
import { r2GetObject } from "../lib/r2Client.js";
import { parseMcqMarkScheme } from "../services/mcqParser.js";
import { chunkStructuredPaper, type ParsedQuestionRow } from "../services/paperChunker.js";
import {
  ensureCatalogPaperInR2,
  extractPdfPagesFromBuffer,
  filterCatalogPapers,
  loadCatalogManifest,
} from "../services/r2CatalogService.js";
import {
  DEFAULT_CAMBRIDGE_TEMPLATES,
  listUserSubjects,
  saveUserSubjects,
} from "./subjects.js";
import {
  listPaperQuestions,
  listUserPapers,
  savePaperQuestions,
  saveUserPapers,
  type PaperRecord,
  type QuestionRecord,
} from "./papers.js";

export const catalogRoutes = new Hono<AuthContext>();

/**
 * GET /api/catalog
 * Browse pre-populated and on-demand A-Level past papers from the `lockedin` R2 catalog.
 * Supports filtering by subject, year, session, variant, paperType, cacheState, and search query.
 */
catalogRoutes.get("/", async (c) => {
  const subject = c.req.query("subject");
  const yearParam = c.req.query("year");
  const session = c.req.query("session");
  const variant = c.req.query("variant");
  const paperTypeParam = c.req.query("paperType");
  const cacheStateParam = c.req.query("cacheState");
  const q = c.req.query("q");
  const refresh = c.req.query("refresh") === "1";

  const manifest = await loadCatalogManifest(refresh);
  const year = yearParam && yearParam !== "all" ? parseInt(yearParam, 10) : undefined;
  const paperType =
    paperTypeParam === "mcq" || paperTypeParam === "structured" ? paperTypeParam : undefined;
  const cacheState =
    cacheStateParam === "cached" || cacheStateParam === "on_demand" ? cacheStateParam : "all";

  const result = filterCatalogPapers(manifest, {
    subject,
    year: Number.isFinite(year) ? year : undefined,
    session,
    variant,
    paperType,
    cacheState,
    q,
  });

  return c.json(result);
});

/**
 * GET /api/catalog/:id/pdf?kind=qp|ms&download=0|1
 * Serves the QP or MS PDF directly from `lockedin` R2.
 * If the paper is an on-demand archive entry (`cachedInR2: false`), automatically fetches,
 * validates, and caches both QP and MS into `lockedin` R2 before streaming.
 */
catalogRoutes.get("/:id/pdf", async (c) => {
  const catalogId = c.req.param("id");
  const kind = c.req.query("kind") === "ms" ? "ms" : "qp";
  const download = c.req.query("download") === "1";

  let paper = await ensureCatalogPaperInR2(catalogId);
  let objectKey = kind === "ms" ? paper.msObjectKey : paper.qpObjectKey;
  const rangeHeader = c.req.header("Range");

  let obj = await r2GetObject(objectKey, rangeHeader);
  if (!obj) {
    // Retry once with forceVerify in case R2 object was missing despite cachedInR2 flag
    paper = await ensureCatalogPaperInR2(catalogId, { forceVerify: true });
    objectKey = kind === "ms" ? paper.msObjectKey : paper.qpObjectKey;
    obj = await r2GetObject(objectKey, rangeHeader);
  }
  if (!obj) {
    return c.json(formatErrorEnvelope("NOT_FOUND", "PDF not found in R2 storage"), 404);
  }

  const fileName = objectKey.split("/").pop() || `${paper.id}_${kind}.pdf`;
  const headers = new Headers({
    "Content-Type": "application/pdf",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
    "Content-Length": String(obj.bytes.byteLength),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=3600",
  });
  if (obj.contentRange) {
    headers.set("Content-Range", obj.contentRange);
  }

  return new Response(new Uint8Array(obj.bytes), {
    status: obj.status === 206 ? 206 : 200,
    headers,
  });
});

/**
 * POST /api/catalog/:id/start
 * Imports a catalog past paper into the authenticated user's workspace (reusing if already imported),
 * triggers lazy-caching to R2 if needed, extracts & chunks questions from R2 PDFs, and returns paper + questions.
 */
catalogRoutes.post("/:id/start", authMiddleware, async (c) => {
  const user = getAuthenticatedUser(c);
  const catalogId = c.req.param("id");

  // 1. Ensure both QP & MS PDFs are cached in `lockedin` R2
  const catalogPaper = await ensureCatalogPaperInR2(catalogId);

  // 2. Check if user already imported this catalog paper
  const existingList = await listUserPapers(user.id);
  const existingPaper = existingList.find((p) => p.paper_code === catalogPaper.paperCode);
  if (existingPaper) {
    const existingQuestions = await listPaperQuestions(user.id, existingPaper.id);
    return c.json({
      paper: existingPaper,
      questions: existingQuestions,
      cachedInR2: catalogPaper.cachedInR2,
      reused: true,
    });
  }

  // 3. Ensure matching Subject exists for the user
  const template = DEFAULT_CAMBRIDGE_TEMPLATES.find((t) => t.code === catalogPaper.subjectCode);
  const topics = template?.syllabus_topics ?? [];

  const userSubjects = (await listUserSubjects(user.id)).slice();
  let sub = userSubjects.find((s) => s.code === catalogPaper.subjectCode);
  if (!sub) {
    const now = new Date().toISOString();
    sub = {
      id: crypto.randomUUID(),
      user_id: user.id,
      code: catalogPaper.subjectCode,
      name: catalogPaper.subjectName,
      syllabus_topics: topics,
      created_at: now,
      updated_at: now,
    };
    userSubjects.push(sub);
    await saveUserSubjects(user.id, userSubjects);
  }
  const subjectId = sub.id;

  // 4. Fetch QP + MS PDF bytes from R2 and extract text pages for auto-chunking
  const [qpObj, msObj] = await Promise.all([
    r2GetObject(catalogPaper.qpObjectKey),
    r2GetObject(catalogPaper.msObjectKey),
  ]);

  const qpPages = qpObj ? await extractPdfPagesFromBuffer(qpObj.bytes, 16) : [];
  const msPages = msObj ? await extractPdfPagesFromBuffer(msObj.bytes, 16) : [];

  let parsedQuestions: ParsedQuestionRow[] = [];
  if (catalogPaper.paperType === "mcq") {
    const fullMsText = msPages.join("\n\n");
    const mcqList = await parseMcqMarkScheme(fullMsText, user.id);
    parsedQuestions =
      mcqList.length > 0
        ? mcqList.map((m, idx) => ({
            question_number: m.question_number,
            page_numbers: [Math.ceil((idx + 1) / 4) + 1],
            max_marks: 1,
            topic_tag: `Q${m.question_number}`,
            ms_text: `Correct option: ${m.mcq_correct_option}`,
            ms_mark_codes: ["B1"],
            ms_keywords: [],
            mcq_correct_option: m.mcq_correct_option,
            order_index: idx,
          }))
        : Array.from({ length: catalogPaper.totalMarks || 30 }, (_, idx) => ({
            question_number: String(idx + 1),
            page_numbers: [Math.ceil((idx + 1) / 4) + 1],
            max_marks: 1,
            topic_tag: `Q${idx + 1}`,
            ms_text: "Refer to official Mark Scheme PDF",
            ms_mark_codes: ["B1"],
            ms_keywords: [],
            mcq_correct_option: "A",
            order_index: idx,
          }));
  } else {
    parsedQuestions = await chunkStructuredPaper(qpPages, msPages, [], user.id);
  }

  const computedMarks = parsedQuestions.reduce((sum, q) => sum + q.max_marks, 0);
  const totalMarks = computedMarks > 0 ? computedMarks : catalogPaper.totalMarks;
  const paperId = crypto.randomUUID();
  const now = new Date().toISOString();

  const paperRecord: PaperRecord = {
    id: paperId,
    user_id: user.id,
    subject_id: subjectId,
    paper_code: catalogPaper.paperCode,
    paper_type: catalogPaper.paperType,
    year: catalogPaper.year,
    session: catalogPaper.session,
    variant: catalogPaper.variant,
    total_marks: totalMarks,
    duration_minutes: catalogPaper.durationMinutes,
    qp_object_key: catalogPaper.qpObjectKey,
    ms_object_key: catalogPaper.msObjectKey,
    er_object_key: null,
    grade_thresholds: null,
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

  return c.json({
    paper: paperRecord,
    questions: questionRecords,
    cachedInR2: catalogPaper.cachedInR2,
    reused: false,
  });
});
