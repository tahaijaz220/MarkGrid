import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { GradingProgressView } from "./GradingProgressView.tsx";
import * as gradeStreamClient from "@/lib/gradeStreamClient.ts";

describe("GradingProgressView Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("streams progress messages and renders graded summary with 3-bullet action plan", async () => {
    vi.spyOn(gradeStreamClient, "streamAttemptGrading").mockImplementation(
      async (_attemptId, callbacks) => {
        callbacks.onStart?.({
          attemptId: "att-1",
          paperCode: "9702/22/M/J/26",
          paperType: "structured",
          totalQuestions: 2,
        });
        callbacks.onProgress?.({
          completed: 1,
          total: 2,
          questionId: "q1",
          questionNumber: "1(a)",
          earnedMarks: 3,
          maxMarks: 3,
          message: "Grading Q1(a)... (1/2)",
        });

        const completePayload: gradeStreamClient.GradeCompletePayload = {
          attempt: {
            id: "att-1",
            paper_id: "p1",
            status: "graded",
            total_score: 61,
            max_score: 75,
            predicted_grade: "A",
            paper_insight_summary: {
              totalScore: 61,
              maxScore: 75,
              predictedGrade: "A",
              nextGrade: "A*",
              marksToNextGrade: 4,
              boundarySummary: "61/75 - Grade A (4 marks off A*)",
              actionPlanBullets: [
                "Recover 2 marks in Q3(b) by explicitly stating conservation of momentum.",
                "Watch significant figures in Q5(a) thermal calculations.",
                "Pacing stayed well under 72s/mark budget.",
              ],
              gapCounts: { missing_keyword: 4 },
              totalTimeSeconds: 2400,
              budgetTimeSeconds: 5400,
            },
          },
          responses: [
            {
              id: "r1",
              attempt_id: "att-1",
              question_id: "q1",
              input_mode: "canvas",
              answer_object_keys: [],
              time_spent_seconds: 90,
              hints_used: 0,
              earned_marks: 3,
              mark_breakdown: {
                mark_items: [
                  { code: "M1", earned: 1, max: 1, status: "earned", reason: "Valid method" },
                  { code: "A1", earned: 2, max: 2, status: "earned", reason: "Exact value" },
                ],
                earned_marks: 3,
                matched_keywords: [],
                missing_keywords: [],
                gap_category: "none",
                feedback_text: "Clean derivation.",
                examiner_trap_note: null,
              },
              missing_keywords: [],
              gap_category: "none",
              feedback_text: "Clean derivation.",
            },
          ],
          summary: {
            totalScore: 61,
            maxScore: 75,
            predictedGrade: "A",
            nextGrade: "A*",
            marksToNextGrade: 4,
            boundarySummary: "61/75 - Grade A (4 marks off A*)",
            actionPlanBullets: [
              "Recover 2 marks in Q3(b) by explicitly stating conservation of momentum.",
              "Watch significant figures in Q5(a) thermal calculations.",
              "Pacing stayed well under 72s/mark budget.",
            ],
            gapCounts: { missing_keyword: 4 },
            totalTimeSeconds: 2400,
            budgetTimeSeconds: 5400,
          },
        };

        callbacks.onComplete?.(completePayload);
        return completePayload;
      },
    );

    render(
      <GradingProgressView
        attemptId="att-1"
        paperCode="9702/22/M/J/26"
        totalQuestions={2}
        onBackToLibrary={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Graded Script Summary")).toBeInTheDocument();
      expect(screen.getByText("61/75")).toBeInTheDocument();
      expect(screen.getByText("61/75 - Grade A (4 marks off A*)")).toBeInTheDocument();
      expect(screen.getByText(/conservation of momentum/i)).toBeInTheDocument();
    });
  });
});
