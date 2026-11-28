import { describe, it, expect } from "vitest";
import { heuristicCambridgeStructuredChunker } from "./paperChunker.js";

describe("paperChunker Service", () => {
  it("heuristically splits Cambridge structured paper into ordered questions", () => {
    const qpPages = [
      "Cambridge International AS & A Level Physics 9702/22\nPage 1 Instructions",
      "Question 1 (a) State the difference between vector and scalar quantities. [1]\n(b) A car moves with constant acceleration...",
      "Question 2 (a) Define work done. [1]\n(b) Calculate the kinetic energy of the mass. [3]",
      "Question 3 (a) Explain what is meant by diffraction of a wave. [2]",
    ];

    const msPages = [
      "Mark Scheme Cambridge International AS & A Level Physics 9702/22",
      "1(a) vector has magnitude and direction, scalar has magnitude only B1 [1]\n1(b) s = ut + 1/2 at^2 M1\nsubstitution: 15 * 4 + 0.5 * 2 * 16 M1\na = 76 m A1 [3]",
      "2(a) force * distance in direction of force B1 [1]\n2(b) Ek = 1/2 mv^2 M1\ncalculation gives 450 J A1 [2]",
      "3(a) spreading of a wave passing through a gap or edge B1\nwavelength comparable to gap width B1 [2]",
    ];

    const erPages = [
      "Examiner Report 9702/22\nQuestion 1(a): Many candidates forgot to state direction for vector quantities.",
    ];

    const result = heuristicCambridgeStructuredChunker(qpPages, msPages, erPages);

    expect(result.length).toBeGreaterThanOrEqual(3);
    const q1a = result.find((r) => r.question_number.startsWith("1"));
    expect(q1a).toBeDefined();
    expect(q1a?.ms_mark_codes.length).toBeGreaterThan(0);
    expect(q1a?.er_commentary).toBeDefined();
  });
});
