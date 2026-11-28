export type GapCategory =
  | "none"
  | "conceptual"
  | "missing_keyword"
  | "arithmetic_algebra"
  | "skipped_working"
  | "unit_sigfig"
  | "misread_question";

export interface ReviewMarkItem {
  code: string;
  earned: number;
  max: number;
  status: "earned" | "partial" | "missed";
  reason: string;
}

export interface ReviewRedPenMark {
  type: "tick" | "cross" | "circle_score" | "underline" | "margin_note";
  page_number: number;
  x: number;
  y: number;
  label: string;
}

export interface ReviewMarkBreakdown {
  mark_items: ReviewMarkItem[];
  earned_marks: number;
  matched_keywords: string[];
  missing_keywords: string[];
  gap_category: GapCategory;
  feedback_text: string;
  examiner_trap_note: string | null;
  red_pen_marks?: ReviewRedPenMark[];
}

export interface ReviewAppealEntry {
  timestamp: string;
  dispute_note: string;
  previous_marks: number;
  new_marks: number;
  decision: "upheld" | "adjusted" | "rejected";
  rationale: string;
  model_used: string;
}

export interface PaperInsightSummaryDto {
  totalScore?: number;
  maxScore?: number;
  predictedGrade?: string | null;
  nextGrade?: string | null;
  marksToNextGrade?: number | null;
  boundarySummary?: string;
  actionPlanBullets?: string[];
  gapCounts?: Record<string, number>;
  totalTimeSeconds?: number;
  budgetTimeSeconds?: number;
}

export interface ReviewPaper {
  id: string;
  paper_code: string;
  paper_type: "mcq" | "structured";
  year: number;
  session: string;
  variant: string;
  total_marks: number;
  duration_minutes: number;
  qp_object_key?: string;
  grade_thresholds?: Record<string, number> | null;
}

export interface ReviewQuestion {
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
}

export interface ReviewResponse {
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
  mark_breakdown?: ReviewMarkBreakdown | null;
  missing_keywords: string[];
  gap_category: GapCategory;
  feedback_text?: string | null;
  examiner_trap_note?: string | null;
  model_used?: string | null;
  appeal_history: ReviewAppealEntry[];
}

export interface ReviewAttempt {
  id: string;
  paper_id: string;
  status: "in_progress" | "grading" | "graded";
  started_at: string;
  submitted_at?: string | null;
  total_score?: number | null;
  max_score: number;
  predicted_grade?: string | null;
  paper_insight_summary?: PaperInsightSummaryDto | null;
  created_at: string;
}

export const GAP_LABELS: Record<GapCategory, string> = {
  none: "No Gap",
  conceptual: "Conceptual",
  missing_keyword: "Missing Keyword",
  arithmetic_algebra: "Arithmetic / Algebra",
  skipped_working: "Skipped Working",
  unit_sigfig: "Units / SigFigs",
  misread_question: "Misread Question",
};
