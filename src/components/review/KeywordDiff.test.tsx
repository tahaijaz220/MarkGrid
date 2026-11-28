import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { KeywordDiff } from "./KeywordDiff.tsx";

describe("KeywordDiff Component", () => {
  it("renders matched vs missing Cambridge keywords and highlights matched phrases inline", () => {
    render(
      <KeywordDiff
        msKeywords={["path difference", "constructive interference", "coherent sources"]}
        matchedKeywords={["constructive interference"]}
        missingKeywords={["path difference", "coherent sources"]}
        studentAnswerText="Waves superpose to give constructive interference at point P."
      />,
    );

    expect(screen.getByText("1/3 matched")).toBeInTheDocument();
    expect(screen.getByText("path difference")).toBeInTheDocument();
    expect(screen.getByText("coherent sources")).toBeInTheDocument();

    // Check inline highlight mark element exists for matched phrase
    const marks = document.querySelectorAll("mark");
    expect(marks.length).toBe(1);
    expect(marks[0]?.textContent).toBe("constructive interference");
  });

  it("does not mark msKeywords as matched when question was unanswered or ungraded", () => {
    render(
      <KeywordDiff
        msKeywords={["path difference", "coherent sources"]}
        matchedKeywords={[]}
        missingKeywords={[]}
        studentAnswerText={null}
        hasEvaluatedWorking={false}
      />,
    );

    expect(screen.getByText("0/2 matched")).toBeInTheDocument();
  });
});
