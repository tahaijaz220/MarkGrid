import { listUserSubjects, type SubjectRecord } from "../routes/subjects.js";
import {
  listPaperQuestions,
  listUserPapers,
  type PaperRecord,
  type QuestionRecord,
} from "../routes/papers.js";
import {
  listAttemptResponses,
  listUserAttempts,
} from "./gradingRepository.js";
import type { AttemptRecord, QuestionResponseRecord } from "../routes/attempts.js";

export interface AnalyticsSourceData {
  subjects: SubjectRecord[];
  papers: PaperRecord[];
  questions: QuestionRecord[];
  attempts: AttemptRecord[];
  responses: QuestionResponseRecord[];
}

/**
 * Fetches all subjects, papers, questions, graded attempts, and responses
 * belonging to the authenticated user from Cloudflare R2 (or in-memory test stores).
 */
export async function getUserAnalyticsSourceData(
  userId: string,
): Promise<AnalyticsSourceData> {
  const [subjects, papers, gradedAttempts] = await Promise.all([
    listUserSubjects(userId),
    listUserPapers(userId),
    listUserAttempts(userId, { status: "graded" }),
  ]);

  const attempts = gradedAttempts.slice().sort((a, b) => {
    const ta = new Date(a.submitted_at ?? a.created_at).getTime();
    const tb = new Date(b.submitted_at ?? b.created_at).getTime();
    return ta - tb;
  });

  const [questionLists, responseLists] = await Promise.all([
    Promise.all(papers.map((p) => listPaperQuestions(userId, p.id))),
    Promise.all(attempts.map((att) => listAttemptResponses(att.id, userId))),
  ]);

  return {
    subjects,
    papers,
    questions: questionLists.flat(),
    attempts,
    responses: responseLists.flat(),
  };
}
