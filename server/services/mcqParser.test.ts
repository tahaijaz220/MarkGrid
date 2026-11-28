import { describe, it, expect } from "vitest";
import { parseMcqMarkScheme } from "./mcqParser.js";

describe("mcqParser Service", () => {
  it("deterministically extracts 40 MCQ questions from Cambridge Paper 1 format", async () => {
    // Generate realistic Cambridge Paper 1 MS layout
    let sampleMsText = "Cambridge Assessment International Education\nPaper 1 Multiple Choice\n\nQuestion | Key\n";
    const expectedKeys = ["A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D"];
    for (let i = 1; i <= 40; i++) {
      sampleMsText += `${i}\t${expectedKeys[i - 1]}\n`;
    }

    const result = await parseMcqMarkScheme(sampleMsText);
    expect(result.length).toBe(40);
    expect(result[0]?.question_number).toBe("1");
    expect(result[0]?.mcq_correct_option).toBe("A");
    expect(result[1]?.question_number).toBe("2");
    expect(result[1]?.mcq_correct_option).toBe("B");
    expect(result[39]?.question_number).toBe("40");
    expect(result[39]?.mcq_correct_option).toBe("D");
    expect(result.every((q) => q.max_marks === 1)).toBe(true);
  });
});
