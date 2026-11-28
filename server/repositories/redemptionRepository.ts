import {
  readR2Json,
  shouldUseR2Persistence,
  userDbKey,
  writeR2Json,
} from "../lib/r2DataStore.js";
import { listUserSubjects, type SubjectRecord } from "../routes/subjects.js";
import {
  listPaperQuestions,
  listUserPapers,
  type PaperRecord,
  type QuestionRecord,
} from "../routes/papers.js";
import { listAttemptResponses, listUserAttempts } from "./gradingRepository.js";
import type { QuestionResponseRecord } from "../routes/attempts.js";

export interface RedemptionQueueRecord {
  id: string;
  user_id: string;
  question_id: string;
  last_attempt_response_id?: string | null;
  box_level: number;
  next_review_at: string;
  mastered: boolean;
  created_at: string;
}

export interface RedemptionEntryContext {
  queueItem: RedemptionQueueRecord;
  question: QuestionRecord;
  paper: PaperRecord;
  subject?: SubjectRecord;
  lastResponse?: QuestionResponseRecord;
}

export interface OwnedQuestionContext {
  question: QuestionRecord;
  paper: PaperRecord;
  lastResponse?: QuestionResponseRecord;
}

export const devRedemptionStore = new Map<string, RedemptionQueueRecord[]>();

async function loadRedemptionQueue(userId: string): Promise<RedemptionQueueRecord[]> {
  if (shouldUseR2Persistence()) {
    const list = await readR2Json<RedemptionQueueRecord[]>(
      userDbKey(userId, "redemption.json"),
      [],
    );
    devRedemptionStore.set(userId, list);
    return list;
  }
  return devRedemptionStore.get(userId) ?? [];
}

async function saveRedemptionQueue(
  userId: string,
  list: RedemptionQueueRecord[],
): Promise<void> {
  devRedemptionStore.set(userId, list);
  await writeR2Json(userDbKey(userId, "redemption.json"), list);
}

/**
 * Lists all redemption queue records enriched with paper/question/subject/last-response
 * context strictly belonging to `userId`.
 */
export async function listUserRedemptionEntries(
  userId: string,
): Promise<RedemptionEntryContext[]> {
  const queueRows = (await loadRedemptionQueue(userId)).slice().sort((a, b) => {
    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
    return new Date(a.next_review_at).getTime() - new Date(b.next_review_at).getTime();
  });

  if (queueRows.length === 0) return [];

  const [subjects, papers, attempts] = await Promise.all([
    listUserSubjects(userId),
    listUserPapers(userId),
    listUserAttempts(userId),
  ]);

  const paperMap = new Map<string, PaperRecord>(papers.map((p) => [p.id, p]));
  const [questionLists, responseLists] = await Promise.all([
    Promise.all(papers.map((p) => listPaperQuestions(userId, p.id))),
    Promise.all(attempts.map((att) => listAttemptResponses(att.id, userId))),
  ]);

  const questionMap = new Map<string, QuestionRecord>();
  for (const qList of questionLists) {
    for (const q of qList) {
      questionMap.set(q.id, q);
    }
  }

  const responseMap = new Map<string, QuestionResponseRecord>();
  for (const rList of responseLists) {
    for (const r of rList) {
      responseMap.set(r.id, r);
    }
  }

  const entries: RedemptionEntryContext[] = [];
  for (const item of queueRows) {
    const question = questionMap.get(item.question_id);
    if (!question) continue;
    const paper = paperMap.get(question.paper_id);
    if (!paper) continue;
    const subject = subjects.find(
      (s) => s.id === paper.subject_id || s.code === paper.subject_id,
    );
    const lastResponse = item.last_attempt_response_id
      ? responseMap.get(item.last_attempt_response_id)
      : undefined;
    entries.push({ queueItem: item, question, paper, subject, lastResponse });
  }

  return entries;
}

/**
 * Fetches a single redemption item strictly owned by `userId` along with question/paper/lastResponse.
 */
export async function getRedemptionEntryById(
  userId: string,
  queueId: string,
): Promise<RedemptionEntryContext | null> {
  const entries = await listUserRedemptionEntries(userId);
  return entries.find((e) => e.queueItem.id === queueId) ?? null;
}

/**
 * Verifies that `questionId` belongs to a paper owned by `userId`.
 */
export async function getOwnedQuestionForRedemption(
  userId: string,
  questionId: string,
  responseId?: string,
): Promise<OwnedQuestionContext | null> {
  const papers = await listUserPapers(userId);
  const paperMap = new Map<string, PaperRecord>(papers.map((p) => [p.id, p]));
  const questionLists = await Promise.all(papers.map((p) => listPaperQuestions(userId, p.id)));

  let foundQuestion: QuestionRecord | undefined;
  let foundPaper: PaperRecord | undefined;

  for (const qList of questionLists) {
    const q = qList.find((item) => item.id === questionId);
    if (q) {
      foundQuestion = q;
      foundPaper = paperMap.get(q.paper_id);
      break;
    }
  }

  if (!foundQuestion || !foundPaper) return null;

  let lastResponse: QuestionResponseRecord | undefined;
  if (responseId) {
    const attempts = await listUserAttempts(userId);
    const responseLists = await Promise.all(
      attempts.map((att) => listAttemptResponses(att.id, userId)),
    );
    for (const rList of responseLists) {
      const match = rList.find((r) => r.id === responseId && r.question_id === questionId);
      if (match) {
        lastResponse = match;
        break;
      }
    }
  }

  return { question: foundQuestion, paper: foundPaper, lastResponse };
}

/**
 * Inserts or updates the `(user_id, question_id)` entry in `redemption_queue`
 * without creating duplicate queue rows for the same question.
 */
export async function upsertRedemptionQueueItem(params: {
  userId: string;
  questionId: string;
  lastAttemptResponseId?: string | null;
  boxLevel: number;
  nextReviewAt: string;
  mastered: boolean;
}): Promise<RedemptionQueueRecord> {
  const list = (await loadRedemptionQueue(params.userId)).slice();
  const idx = list.findIndex((r) => r.question_id === params.questionId);

  if (idx !== -1) {
    const updated: RedemptionQueueRecord = {
      ...list[idx]!,
      last_attempt_response_id:
        params.lastAttemptResponseId !== undefined
          ? params.lastAttemptResponseId
          : list[idx]!.last_attempt_response_id ?? null,
      box_level: params.boxLevel,
      next_review_at: params.nextReviewAt,
      mastered: params.mastered,
    };
    list[idx] = updated;
    await saveRedemptionQueue(params.userId, list);
    return updated;
  }

  const created: RedemptionQueueRecord = {
    id: crypto.randomUUID(),
    user_id: params.userId,
    question_id: params.questionId,
    last_attempt_response_id: params.lastAttemptResponseId ?? null,
    box_level: params.boxLevel,
    next_review_at: params.nextReviewAt,
    mastered: params.mastered,
    created_at: new Date().toISOString(),
  };
  await saveRedemptionQueue(params.userId, [...list, created]);
  return created;
}

/**
 * Updates box_level, next_review_at, and mastered state on an existing user-owned queue item.
 */
export async function updateRedemptionQueueItem(
  userId: string,
  queueId: string,
  patch: {
    box_level: number;
    next_review_at: string;
    mastered: boolean;
    last_attempt_response_id?: string | null;
  },
): Promise<RedemptionQueueRecord | null> {
  const list = (await loadRedemptionQueue(userId)).slice();
  const idx = list.findIndex((item) => item.id === queueId);
  if (idx === -1) return null;

  const updated: RedemptionQueueRecord = {
    ...list[idx]!,
    ...patch,
  };
  list[idx] = updated;
  await saveRedemptionQueue(userId, list);
  return updated;
}

/**
 * Deletes a user-owned entry from the user's redemption queue.
 */
export async function deleteRedemptionQueueItem(
  userId: string,
  queueId: string,
): Promise<boolean> {
  const list = await loadRedemptionQueue(userId);
  const next = list.filter((item) => item.id !== queueId);
  if (next.length === list.length) return false;
  await saveRedemptionQueue(userId, next);
  return true;
}
