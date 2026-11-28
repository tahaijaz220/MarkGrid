import { getApiBaseUrl } from "./apiClient.ts";
import { getBearerToken } from "./authTokenBridge.ts";

export interface GradedMarkItem {
  code: string;
  earned: number;
  max: number;
  status: "earned" | "partial" | "missed";
  reason: string;
}

export interface GradedMarkBreakdown {
  mark_items: GradedMarkItem[];
  earned_marks: number;
  matched_keywords: string[];
  missing_keywords: string[];
  gap_category: string;
  feedback_text: string;
  examiner_trap_note: string | null;
}

export interface GradedResponseItem {
  id: string;
  attempt_id: string;
  question_id: string;
  input_mode: "canvas" | "photo" | "typed" | "mcq";
  answer_text?: string | null;
  answer_object_keys: string[];
  time_spent_seconds: number;
  hints_used: number;
  is_flagged?: boolean;
  earned_marks?: number | null;
  mark_breakdown?: GradedMarkBreakdown | null;
  missing_keywords: string[];
  gap_category: string;
  feedback_text?: string | null;
  examiner_trap_note?: string | null;
  model_used?: string | null;
}

export interface PaperInsightSummaryDto {
  totalScore: number;
  maxScore: number;
  predictedGrade: string | null;
  nextGrade: string | null;
  marksToNextGrade: number | null;
  boundarySummary: string;
  actionPlanBullets: string[];
  gapCounts: Record<string, number>;
  totalTimeSeconds: number;
  budgetTimeSeconds: number;
}

export interface GradeProgressPayload {
  completed: number;
  total: number;
  questionId: string;
  questionNumber: string;
  earnedMarks: number;
  maxMarks: number;
  message: string;
}

export interface GradeCompletePayload {
  attempt: {
    id: string;
    paper_id: string;
    status: "graded";
    total_score: number;
    max_score: number;
    predicted_grade: string | null;
    paper_insight_summary: PaperInsightSummaryDto;
  };
  responses: GradedResponseItem[];
  summary: PaperInsightSummaryDto;
}

export interface GradeStreamCallbacks {
  onStart?: (data: {
    attemptId: string;
    paperCode: string;
    paperType: "mcq" | "structured";
    totalQuestions: number;
  }) => void;
  onProgress?: (data: GradeProgressPayload) => void;
  onComplete?: (data: GradeCompletePayload) => void;
  onError?: (message: string) => void;
}

/**
 * Streams grading progress via POST /api/attempts/:id/grade using Bearer auth
 * and VITE_API_BASE_URL (compatible with both Web and Capacitor Android).
 */
export async function streamAttemptGrading(
  attemptId: string,
  callbacks: GradeStreamCallbacks,
  signal?: AbortSignal,
): Promise<GradeCompletePayload> {
  const baseUrl = getApiBaseUrl();
  const token = await getBearerToken();
  const headers = new Headers({
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  });
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${baseUrl}/api/attempts/${attemptId}/grade`, {
    method: "POST",
    headers,
    signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    let message = `Grading failed (${response.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      if (errText) message = errText;
    }
    callbacks.onError?.(message);
    throw new Error(message);
  }

  if (!response.body) {
    throw new Error("Empty response stream from grading endpoint");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completedResult: GradeCompletePayload | null = null;

  const processBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      const msg = "Malformed SSE payload received from grading server";
      callbacks.onError?.(msg);
      throw new Error(msg);
    }

    if (eventName === "start") {
      callbacks.onStart?.(
        parsed as {
          attemptId: string;
          paperCode: string;
          paperType: "mcq" | "structured";
          totalQuestions: number;
        },
      );
    } else if (eventName === "progress") {
      callbacks.onProgress?.(parsed as GradeProgressPayload);
    } else if (eventName === "complete") {
      completedResult = parsed as GradeCompletePayload;
      callbacks.onComplete?.(completedResult);
    } else if (eventName === "error") {
      const errObj = parsed as { error?: { message?: string }; message?: string };
      const msg = errObj.error?.message ?? errObj.message ?? "Grading stream error";
      callbacks.onError?.(msg);
      throw new Error(msg);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepMatch: RegExpExecArray | null;
    while ((sepMatch = /\r?\n\r?\n/.exec(buffer)) !== null) {
      const block = buffer.slice(0, sepMatch.index);
      buffer = buffer.slice(sepMatch.index + sepMatch[0].length);
      if (block.trim().length > 0) {
        processBlock(block);
      }
    }
  }

  if (buffer.trim().length > 0) {
    processBlock(buffer);
  }

  if (!completedResult) {
    throw new Error("Grading stream ended before completion event");
  }

  return completedResult;
}
