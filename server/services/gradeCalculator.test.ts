import { describe, it, expect } from "vitest";
import { calculateGradePrediction } from "./gradeCalculator.js";

describe("calculateGradePrediction", () => {
  const thresholds = {
    "A*": 65,
    A: 55,
    B: 47,
    C: 39,
    D: 31,
    E: 23,
  };

  it("identifies Grade A and exact marks off A*", () => {
    const res = calculateGradePrediction(61, 75, thresholds);
    expect(res.predictedGrade).toBe("A");
    expect(res.nextGrade).toBe("A*");
    expect(res.marksToNextGrade).toBe(4);
    expect(res.boundarySummary).toBe("61/75 - Grade A (4 marks off A*)");
  });

  it("handles top A* boundary with positive buffer", () => {
    const res = calculateGradePrediction(69, 75, thresholds);
    expect(res.predictedGrade).toBe("A*");
    expect(res.nextGrade).toBeNull();
    expect(res.marksToNextGrade).toBe(0);
    expect(res.boundarySummary).toBe("69/75 - Grade A* (+4 above A*)");
  });

  it("handles score below lowest E threshold as Grade U", () => {
    const res = calculateGradePrediction(20, 75, thresholds);
    expect(res.predictedGrade).toBe("U");
    expect(res.nextGrade).toBe("E");
    expect(res.marksToNextGrade).toBe(3);
    expect(res.boundarySummary).toBe("20/75 - Grade U (3 marks off E)");
  });

  it("falls back gracefully when no grade thresholds are configured", () => {
    const res = calculateGradePrediction(60, 75, null);
    expect(res.predictedGrade).toBeNull();
    expect(res.nextGrade).toBeNull();
    expect(res.boundarySummary).toContain("60/75 (80%)");
  });
});
