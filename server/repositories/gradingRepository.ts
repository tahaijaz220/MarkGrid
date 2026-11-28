import {
  readR2Json,
  shouldUseR2Persistence,
  userDbKey,
  writeR2Json,
} from "../lib/r2DataStore.js";
import {
  listPaperQuestions,
  listUserPapers,
  type PaperRecord,
  type QuestionRecord,
} from "../routes/papers.js";
import {
  devAttemptsStore,
  devResponsesStore,
  type AttemptRecord,
  type QuestionResponseRecord,
} from "../routes/attempts.js";

export interface ApiUsageLogRecord {
  id: string;
  user_id: string;
  endpoint: string;
  model_used: string;
  input_tokens: number;
  output_tokens: number;
  estimated_usd: number;
  created_at: string;
}

export interface AttemptGradingContext {
  attempt: AttemptRecord;
  paper: PaperRecord;
  questions: QuestionRecord[];
  responses: QuestionResponseRecord[];
}

export interface ResponseAppealContext {
  response: QuestionResponseRecord;
  attempt: AttemptRecord;
  paper: PaperRecord;
  question: QuestionRecord;
  allQuestions: QuestionRecord[];
}

export const devUsageLogsStore = new Map<string, ApiUsageLogRecord[]>();

// Maps attemptId -> userId so 1-argument repository calls resolve user-scoped R2 keys cleanly
const attemptOwnerCache = new Map<string, string>();

export function registerAttemptOwner(attemptId: string, userId: string): void {
  attemptOwnerCache.set(attemptId, userId);
}

export async function listUserAttempts(
  userId: string,
  filters?: { paperId?: string; status?: AttemptRecord["status"] },
): Promise<AttemptRecord[]> {
  let list: AttemptRecord[];
  if (shouldUseR2Persistence()) {
    list = await readR2Json<AttemptRecord[]>(userDbKey(userId, "attempts.json"), []);
    devAttemptsStore.set(userId, list);
  } else {
    list = (devAttemptsStore.get(userId) ?? []).slice();
  }

  for (const att of list) {
    attemptOwnerCache.set(att.id, userId);
  }

  if (filters?.paperId) list = list.filter((a) => a.paper_id === filters.paperId);
  if (filters?.status) list = list.filter((a) => a.status === filters.status);
  return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function saveUserAttempts(userId: string, list: AttemptRecord[]): Promise<void> {
  devAttemptsStore.set(userId, list);
  for (const att of list) {
    attemptOwnerCache.set(att.id, userId);
  }
  await writeR2Json(userDbKey(userId, "attempts.json"), list);
}

export async function listAttemptResponses(
  attemptId: string,
  userId?: string,
): Promise<QuestionResponseRecord[]> {
  const ownerId = userId ?? attemptOwnerCache.get(attemptId);
  if (shouldUseR2Persistence() && ownerId) {
    const list = await readR2Json<QuestionResponseRecord[]>(
      userDbKey(ownerId, `responses/${attemptId}.json`),
      [],
    );
    devResponsesStore.set(attemptId, list);
    return list;
  }
  return devResponsesStore.get(attemptId) ?? [];
}

export async function saveAttemptResponses(
  userId: string,
  attemptId: string,
  responses: QuestionResponseRecord[],
): Promise<void> {
  attemptOwnerCache.set(attemptId, userId);
  devResponsesStore.set(attemptId, responses);
  await writeR2Json(userDbKey(userId, `responses/${attemptId}.json`), responses);
}

export async function getAttemptWithContext(
  userId: string,
  attemptId: string,
): Promise<AttemptGradingContext | null> {
  const userAttempts = await listUserAttempts(userId);
  const attempt = userAttempts.find((a) => a.id === attemptId);
  if (!attempt) return null;

  const userPapers = await listUserPapers(userId);
  const paper = userPapers.find((p) => p.id === attempt.paper_id);
  if (!paper) return null;

  const questions = (await listPaperQuestions(userId, paper.id))
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  const responses = await listAttemptResponses(attemptId, userId);

  return { attempt, paper, questions, responses };
}

export async function getResponseWithContext(
  userId: string,
  responseId: string,
): Promise<ResponseAppealContext | null> {
  const userAttempts = await listUserAttempts(userId);
  const userPapers = await listUserPapers(userId);

  for (const attempt of userAttempts) {
    const responses = await listAttemptResponses(attempt.id, userId);
    const response = responses.find((r) => r.id === responseId);
    if (response) {
      const paper = userPapers.find((p) => p.id === attempt.paper_id);
      if (!paper) return null;

      const allQuestions = (await listPaperQuestions(userId, paper.id))
        .slice()
        .sort((a, b) => a.order_index - b.order_index);
      const question = allQuestions.find((q) => q.id === response.question_id);
      if (!question) return null;

      return { response, attempt, paper, question, allQuestions };
    }
  }

  return null;
}

export async function upsertQuestionResponse(
  record: QuestionResponseRecord,
  userId?: string,
): Promise<QuestionResponseRecord> {
  const ownerId = userId ?? attemptOwnerCache.get(record.attempt_id);
  const existingList = (await listAttemptResponses(record.attempt_id, ownerId)).slice();
  const idx = existingList.findIndex(
    (r) => r.id === record.id || r.question_id === record.question_id,
  );
  if (idx >= 0) {
    existingList[idx] = record;
  } else {
    existingList.push(record);
  }

  if (ownerId) {
    await saveAttemptResponses(ownerId, record.attempt_id, existingList);
  } else {
    devResponsesStore.set(record.attempt_id, existingList);
  }
  return record;
}

export async function updateAttemptRecord(
  userId: string,
  attemptId: string,
  updates: Partial<AttemptRecord>,
): Promise<AttemptRecord | null> {
  const userAttempts = (await listUserAttempts(userId)).slice();
  const idx = userAttempts.findIndex((a) => a.id === attemptId);
  if (idx === -1) return null;

  const updated: AttemptRecord = {
    ...userAttempts[idx]!,
    ...updates,
  };
  userAttempts[idx] = updated;
  await saveUserAttempts(userId, userAttempts);
  return updated;
}

export async function listApiUsageLogs(userId: string): Promise<ApiUsageLogRecord[]> {
  if (shouldUseR2Persistence()) {
    const logs = await readR2Json<ApiUsageLogRecord[]>(
      userDbKey(userId, "usage_logs.json"),
      [],
    );
    devUsageLogsStore.set(userId, logs);
    return logs.slice().sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }
  return (devUsageLogsStore.get(userId) ?? []).slice().reverse();
}

export async function insertApiUsageLog(
  entry: Omit<ApiUsageLogRecord, "id" | "created_at">,
): Promise<ApiUsageLogRecord> {
  const record: ApiUsageLogRecord = {
    id: crypto.randomUUID(),
    ...entry,
    created_at: new Date().toISOString(),
  };

  const list = shouldUseR2Persistence()
    ? await readR2Json<ApiUsageLogRecord[]>(userDbKey(entry.user_id, "usage_logs.json"), [])
    : (devUsageLogsStore.get(entry.user_id) ?? []).slice();

  list.push(record);
  devUsageLogsStore.set(entry.user_id, list);
  await writeR2Json(userDbKey(entry.user_id, "usage_logs.json"), list);
  return record;
}
