export interface GradeBoundaryResult {
  predictedGrade: string | null;
  nextGrade: string | null;
  marksToNextGrade: number | null;
  boundarySummary: string;
}

const CAMBRIDGE_GRADE_ORDER = ["A*", "A", "B", "C", "D", "E"] as const;

/**
 * Computes predicted Cambridge grade and marks away from the next grade boundary
 * using official paper thresholds when available.
 */
export function calculateGradePrediction(
  totalScore: number,
  maxScore: number,
  gradeThresholds?: Record<string, number> | null,
): GradeBoundaryResult {
  const cleanScore = Math.round(totalScore * 100) / 100;
  const cleanMax = Math.max(1, maxScore);

  if (!gradeThresholds || Object.keys(gradeThresholds).length === 0) {
    const pct = Math.round((cleanScore / cleanMax) * 100);
    return {
      predictedGrade: null,
      nextGrade: null,
      marksToNextGrade: null,
      boundarySummary: `${cleanScore}/${cleanMax} (${pct}%) — No grade thresholds set`,
    };
  }

  // Sort available thresholds descending by grade rank / threshold value
  const entries = Object.entries(gradeThresholds)
    .filter(([, val]) => typeof val === "number" && Number.isFinite(val))
    .sort(([gradeA, valA], [gradeB, valB]) => {
      const idxA = CAMBRIDGE_GRADE_ORDER.indexOf(gradeA as (typeof CAMBRIDGE_GRADE_ORDER)[number]);
      const idxB = CAMBRIDGE_GRADE_ORDER.indexOf(gradeB as (typeof CAMBRIDGE_GRADE_ORDER)[number]);
      if (idxA !== -1 && idxB !== -1) {
        return idxA - idxB;
      }
      return valB - valA;
    });

  if (entries.length === 0) {
    const pct = Math.round((cleanScore / cleanMax) * 100);
    return {
      predictedGrade: null,
      nextGrade: null,
      marksToNextGrade: null,
      boundarySummary: `${cleanScore}/${cleanMax} (${pct}%) — No grade thresholds set`,
    };
  }

  let achievedIndex = -1;
  for (let i = 0; i < entries.length; i++) {
    const [, cutoff] = entries[i]!;
    if (cleanScore >= cutoff) {
      achievedIndex = i;
      break;
    }
  }

  if (achievedIndex === -1) {
    // Below lowest passing boundary -> Grade U, next boundary is lowest grade
    const lowest = entries[entries.length - 1]!;
    const marksNeeded = Math.max(0, Math.round((lowest[1] - cleanScore) * 100) / 100);
    return {
      predictedGrade: "U",
      nextGrade: lowest[0],
      marksToNextGrade: marksNeeded,
      boundarySummary: `${cleanScore}/${cleanMax} - Grade U (${marksNeeded} ${marksNeeded === 1 ? "mark" : "marks"} off ${lowest[0]})`,
    };
  }

  const [predictedGrade, achievedCutoff] = entries[achievedIndex]!;

  if (achievedIndex === 0) {
    // Top grade (typically A*)
    const buffer = Math.round((cleanScore - achievedCutoff) * 100) / 100;
    return {
      predictedGrade,
      nextGrade: null,
      marksToNextGrade: 0,
      boundarySummary: `${cleanScore}/${cleanMax} - Grade ${predictedGrade}${buffer > 0 ? ` (+${buffer} above ${predictedGrade})` : ""}`,
    };
  }

  const [nextGrade, nextCutoff] = entries[achievedIndex - 1]!;
  const marksToNext = Math.max(0, Math.round((nextCutoff - cleanScore) * 100) / 100);

  return {
    predictedGrade,
    nextGrade,
    marksToNextGrade: marksToNext,
    boundarySummary: `${cleanScore}/${cleanMax} - Grade ${predictedGrade} (${marksToNext} ${marksToNext === 1 ? "mark" : "marks"} off ${nextGrade})`,
  };
}
